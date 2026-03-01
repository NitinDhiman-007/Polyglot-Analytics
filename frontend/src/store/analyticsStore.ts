import { create } from 'zustand'

export interface AnalyticsEvent {
  id: string
  type: 'click' | 'page_view' | 'error' | 'conversion' | 'scroll'
  userId: string
  sessionId: string
  pageUrl: string
  elementId?: string
  metadata?: Record<string, string>
  timestamp: number
  country?: string
  browser?: string
}

export interface ChurnPrediction {
  userId: string
  riskScore: number
  riskLevel: 'high' | 'medium' | 'low'
  factors: string[]
}

interface AnalyticsState {
  // Metrics
  totalEvents: number
  uniqueUsers: number
  avgSessionDuration: number
  conversionRate: string
  
  // Events
  events: AnalyticsEvent[]
  recentEvents: AnalyticsEvent[]
  
  // Churn predictions
  churnPredictions: ChurnPrediction[]
  
  // UI State
  isConnected: boolean
  lastUpdate: Date | null
  
  // Actions
  setMetrics: (metrics: Partial<Omit<AnalyticsState, 'setMetrics' | 'events' | 'recentEvents' | 'churnPredictions' | 'isConnected' | 'lastUpdate'>>) => void
  addEvent: (event: AnalyticsEvent) => void
  addEvents: (events: AnalyticsEvent[]) => void
  setChurnPredictions: (predictions: ChurnPrediction[]) => void
  setConnected: (connected: boolean) => void
}

const MAX_RECENT_EVENTS = 50

export const useAnalyticsStore = create<AnalyticsState>((set, get) => ({
  // Initial state
  totalEvents: 125847,
  uniqueUsers: 18432,
  avgSessionDuration: 245,
  conversionRate: '3.2',
  
  events: [],
  recentEvents: [],
  
  churnPredictions: [],
  
  isConnected: false,
  lastUpdate: null,
  
  // Actions
  setMetrics: (metrics) => set((state) => ({
    ...state,
    ...metrics,
    lastUpdate: new Date()
  })),
  
  addEvent: (event) => set((state) => {
    const newRecentEvents = [event, ...state.recentEvents].slice(0, MAX_RECENT_EVENTS)
    return {
      recentEvents: newRecentEvents,
      totalEvents: state.totalEvents + 1,
      lastUpdate: new Date()
    }
  }),
  
  addEvents: (events) => set((state) => {
    const newRecentEvents = [...events, ...state.recentEvents].slice(0, MAX_RECENT_EVENTS)
    return {
      recentEvents: newRecentEvents,
      totalEvents: state.totalEvents + events.length,
      lastUpdate: new Date()
    }
  }),
  
  setChurnPredictions: (predictions) => set((state) => ({
    churnPredictions: predictions
  })),
  
  setConnected: (connected) => set((state) => ({
    isConnected: connected
  }))
}))
