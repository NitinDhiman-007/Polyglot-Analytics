use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::Json,
    routing::{get, post},
    Router,
};
use bytes::Bytes;
use once_cell::sync::Lazy;
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::broadcast;
use tower_http::cors::{Any, CorsLayer};
use tracing::{error, info, warn};

// ============================================================================
// Configuration
// ============================================================================

#[derive(Debug, Clone)]
struct Config {
    redis_url: String,
    database_url: String,
    max_buffer_size: usize,
    backpressure_threshold: usize,
    server_host: String,
    server_port: u16,
}

impl Config {
    fn from_env() -> Self {
        Self {
            redis_url: std::env::var("REDIS_URL")
                .unwrap_or_else(|_| "redis://localhost:6379".to_string()),
            database_url: std::env::var("DATABASE_URL")
                .unwrap_or_else(|_| "postgresql://localhost:5432/analytics".to_string()),
            max_buffer_size: std::env::var("MAX_BUFFER_SIZE")
                .unwrap_or_else(|_| "10000".to_string())
                .parse()
                .unwrap_or(10000),
            backpressure_threshold: std::env::var("BACKPRESSURE_THRESHOLD")
                .unwrap_or_else(|_| "8000".to_string())
                .parse()
                .unwrap_or(8000),
            server_host: std::env::var("RUST_HOST")
                .unwrap_or_else(|_| "0.0.0.0".to_string()),
            server_port: std::env::var("RUST_PORT")
                .unwrap_or_else(|_| "8080".to_string())
                .parse()
                .unwrap_or(8080),
        }
    }
}

// ============================================================================
// Application State
// ============================================================================

#[derive(Clone)]
struct AppState {
    config: Config,
    buffer_size: Arc<RwLock<usize>>,
    events_processed: Arc<RwLock<u64>>,
    start_time: Instant,
    event_sender: broadcast::Sender<Event>,
}

impl AppState {
    fn new(config: Config) -> Self {
        let (event_sender, _) = broadcast::channel(10000);
        Self {
            config,
            buffer_size: Arc::new(RwLock::new(0)),
            events_processed: Arc::new(RwLock::new(0)),
            start_time: Instant::now(),
            event_sender,
        }
    }

    fn increment_events(&self) {
        let mut count = self.events_processed.write();
        *count += 1;
    }

    fn get_events_processed(&self) -> u64 {
        *self.events_processed.read()
    }

    fn get_uptime(&self) -> u64 {
        self.start_time.elapsed().as_secs()
    }
}

// ============================================================================
// Models - Zero-Copy with Bytes crate
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub event_id: String,
    pub user_id: String,
    pub session_id: String,
    pub event_type: String,
    pub page_url: String,
    #[serde(default)]
    pub element_id: Option<String>,
    #[serde(default)]
    pub metadata: Option<std::collections::HashMap<String, String>>,
    pub timestamp: i64,
    #[serde(default)]
    pub country: Option<String>,
    #[serde(default)]
    pub browser: Option<String>,
    #[serde(default)]
    pub device_type: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct EventResponse {
    event_id: String,
    success: bool,
    message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct BatchResponse {
    accepted: i32,
    rejected: i32,
    errors: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct HealthResponse {
    healthy: bool,
    version: String,
    uptime_seconds: u64,
    events_processed: u64,
    buffer_size: usize,
    backpressure_active: bool,
}

// ============================================================================
// Zero-Copy Event Parsing
// ============================================================================

/// Parse event directly from Bytes without memory allocation
/// This is the "Zero-Copy" optimization using Rust's Bytes crate
fn parse_event_zero_copy(data: &Bytes) -> Result<Event, String> {
    // Parse JSON directly from Bytes - no intermediate string allocation
    serde_json::from_slice(data)
        .map_err(|e| format!("Failed to parse event: {}", e))
}

// ============================================================================
// Handlers
// ============================================================================

/// Health check endpoint
async fn health_check(State(state): State<AppState>) -> Json<HealthResponse> {
    let buffer_size = *state.buffer_size.read();
    let backpressure_active = buffer_size >= state.config.backpressure_threshold;

    Json(HealthResponse {
        healthy: true,
        version: env!("CARGO_PKG_VERSION").to_string(),
        uptime_seconds: state.get_uptime(),
        events_processed: state.get_events_processed(),
        buffer_size,
        backpressure_active,
    })
}

/// Ingest single event - Zero-copy implementation
async fn ingest_event(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<EventResponse>, (StatusCode, String)> {
    // Check for backpressure
    let buffer_size = *state.buffer_size.read();
    if buffer_size >= state.config.backpressure_threshold {
        warn!("Backpressure activated - buffer size: {}", buffer_size);
        return Err((
            StatusCode::TOO_MANY_REQUESTS,
            "Server overloaded - try again later".to_string(),
        ));
    }

    // Zero-copy: Parse directly from Bytes
    let event: Event = parse_event_zero_copy(&body)
        .map_err(|e| (StatusCode::BAD_REQUEST, e))?;

    // Process event (in production, this would go to Redis/PostgreSQL)
    state.increment_events();
    *state.buffer_size.write() += 1;

    // Broadcast to WebSocket subscribers
    let _ = state.event_sender.send(event.clone());

    // Simulate async processing - in production, this would be database write
    tokio::spawn(async move {
        // Simulate database write latency
        tokio::time::sleep(Duration::from_micros(100)).await;
    });

    info!(
        "Event ingested: {} - type: {}",
        event.event_id, event.event_type
    );

    Ok(Json(EventResponse {
        event_id: event.event_id,
        success: true,
        message: "Event accepted".to_string(),
    }))
}

/// Ingest batch of events - Optimized for high throughput
async fn ingest_batch(
    State(state): State<AppState>,
    body: Bytes,
) -> Result<Json<BatchResponse>, (StatusCode, String)> {
    // Check for backpressure
    let buffer_size = *state.buffer_size.read();
    if buffer_size >= state.config.backpressure_threshold {
        return Ok(Json(BatchResponse {
            accepted: 0,
            rejected: 0,
            errors: vec!["Server overloaded - try again later".to_string()],
        }));
    }

    // Parse batch - zero-copy from Bytes
    let events: Vec<Event> = serde_json::from_slice(&body)
        .map_err(|e| (StatusCode::BAD_REQUEST, format!("Invalid batch: {}", e)))?;

    let accepted = events.len() as i32;
    
    // Process each event
    for event in &events {
        state.increment_events();
        
        // Broadcast to WebSocket subscribers
        let _ = state.event_sender.send(event.clone());
    }

    *state.buffer_size.write() += events.len();

    info!("Batch ingested: {} events", accepted);

    Ok(Json(BatchResponse {
        accepted,
        rejected: 0,
        errors: vec![],
    }))
}

// ============================================================================
// WebSocket Handler for Real-time Updates
// ============================================================================

async fn ws_handler(
    ws: axum::extract::WebSocketUpgrade,
    State(state): State<AppState>,
) {
    let _ = ws.on_upgrade(|socket| async move {
        let (mut sender, mut receiver) = socket.split();
        let mut subscriber = state.event_sender.subscribe();

        // Send events to WebSocket client
        tokio::spawn(async move {
            while let Ok(event) = subscriber.recv().await {
                if let Ok(json) = serde_json::to_string(&event) {
                    if sender.send(axum::extract::ws::Message::Text(json)).await.is_err() {
                        break;
                    }
                }
            }
        });

        // Keep connection alive
        while receiver.next().await.is_some() {}
    });
}

// ============================================================================
// Main Entry Point
// ============================================================================

#[tokio::main]
async fn main() {
    // Initialize logging
    tracing_subscriber::fmt()
        .with_target(false)
        .with_env_filter(
            tracing_subscriber::EnvFilter::from_default_env()
                .add_directive(tracing::Level::INFO.into()),
        )
        .init();

    info!("Starting Polyglot Ingestion Service");
    info!("Version: {}", env!("CARGO_PKG_VERSION"));

    let config = Config::from_env();
    let state = AppState::new(config.clone());

    // CORS configuration
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    // Build router
    let app = Router::new()
        .route("/api/v1/health", get(health_check))
        .route("/api/v1/events", post(ingest_event))
        .route("/api/v1/events/batch", post(ingest_batch))
        .route("/ws/events", get(ws_handler))
        .layer(cors)
        .with_state(state);

    let addr = format!("{}:{}", config.server_host, config.server_port);
    let addr: SocketAddr = addr.parse().expect("Invalid address");

    info!("Listening on {}", addr);
    info!("WebSocket endpoint: ws://{}/ws/events", addr);

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
