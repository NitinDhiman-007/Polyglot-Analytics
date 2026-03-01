# Rust Ingestion Service Dockerfile
FROM rust:1.75-bookworm as builder

WORKDIR /app

# Copy Cargo files
COPY Cargo.toml Cargo.lock* ./

# Create dummy source to build dependencies
RUN mkdir -p src && echo "fn main() {}" > src/main.rs

# Build dependencies
RUN cargo build --release
RUN rm -rf src

# Copy source
COPY proto/ ./proto/
COPY src/ ./src/

# Build the application
RUN cargo build --release

# Final stage
FROM debian:bookworm-slim

# Install required libraries
RUN apt-get update && apt-get install -y \
    libssl3 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy binary from builder
COPY --from=builder /app/target/release/polyglot-ingestion /app/polyglot-ingestion

# Expose ports
EXPOSE 8080 8081

# Set environment
ENV RUST_LOG=info

# Run the service
CMD ["/app/polyglot-ingestion"]
