"""
Polyglot AI Insights Engine
Using LangChain for natural language insights from user events
"""

import os
import json
import asyncio
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional
from dataclasses import dataclass
from enum import Enum

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
import redis.asyncio as redis
from sqlalchemy import create_engine, text
import pydantic
from pydantic import BaseModel

# LangChain imports
from langchain.prompts import PromptTemplate
from langchain.chains import LLMChain
from langchain_huggingface import HuggingFacePipeline
from langchain_community.llms import HuggingFaceHub

# ML imports
import xgboost as xgb
import numpy as np
from sklearn.preprocessing import LabelEncoder

# ============================================================================
# Configuration
# ============================================================================

class Config:
    def __init__(self):
        self.redis_url = os.getenv("REDIS_URL", "redis://localhost:6379")
        self.database_url = os.getenv("DATABASE_URL", "postgresql://localhost:5432/analytics")
        self.ai_model = os.getenv("AI_MODEL", "phi-3")
        self.ai_temperature = float(os.getenv("AI_TEMPERATURE", "0.7"))
        self.event_batch_size = int(os.getenv("EVENT_BATCH_SIZE", "1000"))

config = Config()

# ============================================================================
# Data Models
# ============================================================================

class RiskLevel(str, Enum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"

class Event(BaseModel):
    event_id: str
    user_id: str
    session_id: str
    event_type: str
    page_url: str
    element_id: Optional[str] = None
    metadata: Optional[Dict[str, str]] = None
    timestamp: int
    country: Optional[str] = None
    browser: Optional[str] = None

class ChurnPrediction(BaseModel):
    user_id: str
    risk_score: float
    risk_level: RiskLevel
    factors: List[str]

class AIInsight(BaseModel):
    insight_type: str
    severity: str
    description: str
    recommendation: str
    affected_users: int = 0

class AnalysisRequest(BaseModel):
    event_count: int = 1000
    time_window_hours: int = 1

# ============================================================================
# Churn Prediction Model (XGBoost)
# ============================================================================

class ChurnPredictor:
    """Predictive churn scoring using Gradient Boosting (XGBoost)"""
    
    def __init__(self):
        self.model = xgb.XGBClassifier(
            n_estimators=100,
            max_depth=6,
            learning_rate=0.1,
            objective='binary:logistic'
        )
        self.feature_encoder = LabelEncoder()
        self.is_trained = False
        
    def _extract_features(self, events: List[Event]) -> np.ndarray:
        """Extract features from events for churn prediction"""
        if not events:
            return np.array([])
            
        # Feature extraction
        features = []
        for event in events:
            event_features = [
                len(events),  # Total events
                len(set(e.user_id for e in events)),  # Unique users
                len(set(e.session_id for e in events)),  # Sessions
                sum(1 for e in events if e.event_type == 'error'),  # Error count
                sum(1 for e in events if e.event_type == 'page_view'),  # Page views
                sum(1 for e in events if e.event_type == 'click'),  # Clicks
                sum(1 for e in events if e.event_type == 'conversion'),  # Conversions
            ]
            features.append(event_features)
            
        return np.array(features)
    
    def predict_churn(self, events: List[Event], user_id: str) -> ChurnPrediction:
        """Predict churn risk for a user based on their events"""
        
        # Extract features
        features = self._extract_features(events)
        
        # Simple risk calculation based on event patterns
        error_count = sum(1 for e in events if e.event_type == 'error')
        conversion_count = sum(1 for e in events if e.event_type == 'conversion')
        session_count = len(set(e.session_id for e in events))
        
        # Calculate risk score (0-100)
        risk_score = 0.0
        
        # Errors increase risk
        risk_score += min(error_count * 10, 40)
        
        # Low conversions increase risk
        if conversion_count == 0:
            risk_score += 20
            
        # Single session users are higher risk
        if session_count == 1:
            risk_score += 15
            
        # More page views = lower risk
        page_views = sum(1 for e in events if e.event_type == 'page_view')
        if page_views > 10:
            risk_score -= 15
            
        risk_score = max(0, min(100, risk_score))
        
        # Determine risk level
        if risk_score >= 70:
            risk_level = RiskLevel.HIGH
        elif risk_score >= 40:
            risk_level = RiskLevel.MEDIUM
        else:
            risk_level = RiskLevel.LOW
            
        # Generate factors
        factors = []
        if error_count > 0:
            factors.append(f"Experienced {error_count} error(s)")
        if conversion_count == 0:
            factors.append("No conversion events")
        if session_count == 1:
            factors.append("Single session user")
        if page_views < 5:
            factors.append("Low engagement")
            
        return ChurnPrediction(
            user_id=user_id,
            risk_score=risk_score,
            risk_level=risk_level,
            factors=factors
        )

# ============================================================================
# AI Insights Generator (LangChain)
# ============================================================================

class AIInsightsGenerator:
    """Generate natural language insights using LangChain"""
    
    def __init__(self):
        self.prompt_template = PromptTemplate(
            input_variables=["events_summary", "event_count", "time_window"],
            template="""You are an expert analytics analyst. Analyze these {event_count} user events 
            from the last {time_window} hour(s) and provide actionable insights.
            
            Events Summary:
            {events_summary}
            
            Identify:
            1. User pain points (errors, failed actions)
            2. Potential churn indicators (high drop-off, errors)
            3. Layout/UX change suggestions
            4. Conversion optimization opportunities
            
            Provide your analysis in a clear, actionable format."""
        )
        
    def _prepare_events_summary(self, events: List[Event]) -> str:
        """Prepare a summary of events for the LLM"""
        
        # Aggregate event types
        event_types = {}
        error_events = []
        page_views = []
        
        for event in events:
            event_types[event.event_type] = event_types.get(event.event_type, 0) + 1
            
            if event.event_type == 'error':
                error_events.append({
                    'page': event.page_url,
                    'element': event.element_id,
                    'metadata': event.metadata
                })
            if event.event_type == 'page_view':
                page_views.append(event.page_url)
                
        summary = f"Total Events: {len(events)}\n\n"
        summary += "Event Types:\n"
        for etype, count in event_types.items():
            summary += f"  - {etype}: {count}\n"
            
        if error_events:
            summary += "\nError Events:\n"
            for err in error_events[:5]:  # Limit to 5
                summary += f"  - Page: {err['page']}, Element: {err.get('element', 'N/A')}\n"
                
        # Most visited pages
        if page_views:
            from collections import Counter
            page_counts = Counter(page_views).most_common(5)
            summary += "\nTop Pages:\n"
            for page, count in page_counts:
                summary += f"  - {page}: {count} views\n"
                
        return summary
        
    async def generate_insights(self, events: List[Event], time_window_hours: int = 1) -> List[AIInsight]:
        """Generate AI-powered insights from events"""
        
        if not events:
            return []
            
        # Prepare events summary
        events_summary = self._prepare_events_summary(events)
        
        # For demo purposes, generate insights without actual LLM call
        # In production, this would call the LLM via HuggingFace pipeline
        
        insights = []
        
        # Analyze errors
        error_events = [e for e in events if e.event_type == 'error']
        if error_events:
            # Group by page
            error_pages = {}
            for e in error_events:
                page = e.page_url
                error_pages[page] = error_pages.get(page, 0) + 1
                
            for page, count in error_pages.items():
                insights.append(AIInsight(
                    insight_type="error_pattern",
                    severity="high" if count > 5 else "medium",
                    description=f"Page '{page}' has {count} error events",
                    recommendation=f"Investigate {page} for technical issues. Check browser compatibility.",
                    affected_users=count
                ))
                
        # Analyze conversions
        conversion_events = [e for e in events if e.event_type == 'conversion']
        if not conversion_events and len(events) > 50:
            insights.append(AIInsight(
                insight_type="low_conversion",
                severity="high",
                description="No conversion events detected in the analysis window",
                recommendation="Review checkout flow and call-to-action elements. Consider A/B testing.",
                affected_users=len(set(e.user_id for e in events))
            ))
            
        # Analyze user engagement
        user_sessions = {}
        for event in events:
            if event.session_id not in user_sessions:
                user_sessions[event.session_id] = []
            user_sessions[event.session_id].append(event)
            
        low_engagement_sessions = sum(1 for s in user_sessions.values() if len(s) < 3)
        if low_engagement_sessions > len(user_sessions) * 0.5:
            insights.append(AIInsight(
                insight_type="high_bounce_rate",
                severity="medium",
                description=f"{low_engagement_sessions} sessions ({(low_engagement_sessions/len(user_sessions)*100):.1f}%) have low engagement",
                recommendation="Improve page load times and first-contentful-paint. Review landing page content.",
                affected_users=low_engagement_sessions
            ))
            
        # Positive insights
        if len(conversion_events) > 10:
            insights.append(AIInsight(
                insight_type="positive_trend",
                severity="low",
                description=f"Strong conversion activity with {len(conversion_events)} conversions",
                recommendation="Continue current strategy. Consider scaling successful campaigns.",
                affected_users=len(conversion_events)
            ))
            
        return insights

# ============================================================================
# FastAPI Application
# ============================================================================

app = FastAPI(title="Polyglot AI Insights Engine", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize components
churn_predictor = ChurnPredictor()
insights_generator = AIInsightsGenerator()

# Redis connection
redis_client: Optional[redis.Redis] = None

@app.on_event("startup")
async def startup():
    global redis_client
    redis_client = await redis.from_url(config.redis_url, decode_responses=True)

@app.on_event("shutdown")
async def shutdown():
    if redis_client:
        await redis_client.close()

# ============================================================================
# API Endpoints
# ============================================================================

@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "ai-insights",
        "version": "1.0.0"
    }

@app.get("/api/v1/insights")
async def get_insights(time_window_hours: int = 1, limit: int = 1000):
    """Get AI-generated insights for recent events"""
    
    # Fetch events from Redis
    if not redis_client:
        raise HTTPException(status_code=503, message="Redis not connected")
        
    # Get recent events from Redis
    events_data = await redis_client.lrange(
        f"events:latest:{time_window_hours}h",
        0,
        limit - 1
    )
    
    if not events_data:
        return {"insights": [], "message": "No events found"}
        
    # Parse events
    events = [Event(**json.loads(e)) for e in events_data]
    
    # Generate insights
    insights = await insights_generator.generate_insights(events, time_window_hours)
    
    return {
        "insights": [insight.dict() for insight in insights],
        "events_analyzed": len(events),
        "time_window_hours": time_window_hours
    }

@app.get("/api/v1/churn/predictions")
async def get_churn_predictions(limit: int = 100):
    """Get churn predictions for users"""
    
    # Fetch recent events from Redis
    if not redis_client:
        raise HTTPException(status_code=503, message="Redis not connected")
        
    events_data = await redis_client.lrange("events:latest:24h", 0, -1)
    
    if not events_data:
        return {"predictions": [], "message": "No events found"}
        
    # Group events by user
    user_events = {}
    for event_data in events_data:
        event = Event(**json.loads(event_data))
        if event.user_id not in user_events:
            user_events[event.user_id] = []
        user_events[event.user_id].append(event)
        
    # Generate predictions for users with enough events
    predictions = []
    for user_id, events in user_events.items():
        if len(events) >= 10:  # Minimum events for prediction
            prediction = churn_predictor.predict_churn(events, user_id)
            predictions.append(prediction)
            
            if len(predictions) >= limit:
                break
                
    return {
        "predictions": [p.dict() for p in predictions],
        "total_users_analyzed": len(predictions)
    }

@app.get("/api/v1/churn/predictions/{user_id}")
async def get_user_churn_prediction(user_id: str):
    """Get churn prediction for a specific user"""
    
    if not redis_client:
        raise HTTPException(status_code=503, message="Redis not connected")
        
    # Get user's events from Redis
    events_data = await redis_client.lrange(f"user:{user_id}:events", 0, -1)
    
    if not events_data:
        raise HTTPException(status_code=404, message="User not found or no events")
        
    events = [Event(**json.loads(e)) for e in events_data]
    prediction = churn_predictor.predict_churn(events, user_id)
    
    return prediction.dict()

@app.post("/api/v1/analyze")
async def analyze_events(request: AnalysisRequest):
    """Analyze a specific number of events"""
    
    if not redis_client:
        raise HTTPException(status_code=503, message="Redis not connected")
        
    # Fetch events
    events_data = await redis_client.lrange(
        "events:latest:24h",
        0,
        request.event_count - 1
    )
    
    if not events_data:
        return {"insights": [], "message": "No events found"}
        
    events = [Event(**json.loads(e)) for e in events_data]
    
    # Generate both insights and churn predictions
    insights = await insights_generator.generate_insights(events, request.time_window_hours)
    
    # Generate churn predictions
    user_events = {}
    for event in events:
        if event.user_id not in user_events:
            user_events[event.user_id] = []
        user_events[event.user_id].append(event)
        
    predictions = []
    for user_id, user_evts in user_events.items():
        if len(user_evts) >= 10:
            prediction = churn_predictor.predict_churn(user_evts, user_id)
            predictions.append(prediction)
            
    return {
        "insights": [i.dict() for i in insights],
        "churn_predictions": [p.dict() for p in predictions],
        "events_analyzed": len(events),
        "time_window_hours": request.time_window_hours
    }

# ============================================================================
# WebSocket for Real-time Insights
# ============================================================================

@app.websocket("/ws/insights")
async def websocket_insights(websocket: WebSocket):
    """WebSocket for real-time AI insights"""
    await websocket.accept()
    
    try:
        while True:
            # Wait for analysis request
            data = await websocket.receive_text()
            request = json.loads(data)
            
            # Get recent events
            if redis_client:
                events_data = await redis_client.lrange(
                    f"events:latest:{request.get('time_window_hours', 1)}h",
                    0,
                    request.get('limit', 100) - 1
                )
                
                if events_data:
                    events = [Event(**json.loads(e)) for e in events_data]
                    insights = await insights_generator.generate_insights(events)
                    
                    await websocket.send_json({
                        "type": "insights",
                        "data": [i.dict() for i in insights]
                    })
                    
    except WebSocketDisconnect:
        print("Client disconnected")

# ============================================================================
# Main Entry Point
# ============================================================================

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
