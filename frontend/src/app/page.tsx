'use client'

import { useState, useEffect } from 'react'
import { 
  Activity, 
  Users, 
  TrendingUp, 
  AlertTriangle, 
  Zap, 
  Brain,
  MousePointer,
  Globe,
  Clock,
  BarChart3,
  RefreshCw,
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight
} from 'lucide-react'
import { LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { useAnalyticsStore } from '@/store/analyticsStore'
import { useWebSocket } from '@/hooks/useWebSocket'

// Mock data for demonstration
const eventTypesData = [
  { name: 'Clicks', value: 45, color: '#3b82f6' },
  { name: 'Page Views', value: 30, color: '#10b981' },
  { name: 'Errors', value: 15, color: '#ef4444' },
  { name: 'Conversions', value: 10, color: '#f59e0b' },
]

const hourlyData = [
  { time: '00:00', events: 1200, unique: 400 },
  { time: '04:00', events: 800, unique: 250 },
  { time: '08:00', events: 2400, unique: 800 },
  { time: '12:00', events: 4500, unique: 1500 },
  { time: '16:00', events: 5200, unique: 1800 },
  { time: '20:00', events: 3800, unique: 1200 },
  { time: '24:00', events: 2100, unique: 700 },
]

const countryData = [
  { country: 'USA', events: 45000, percentage: 35 },
  { country: 'UK', events: 23000, percentage: 18 },
  { country: 'Germany', events: 18000, percentage: 14 },
  { country: 'France', events: 15000, percentage: 12 },
  { country: 'India', events: 12000, percentage: 9 },
  { country: 'Others', events: 15000, percentage: 12 },
]

const recentEvents = [
  { id: '1', type: 'click', user: 'user_123', page: '/pricing', element: 'btn-checkout', time: '2s ago' },
  { id: '2', type: 'error', user: 'user_456', page: '/checkout', element: 'form-payment', time: '5s ago' },
  { id: '3', type: 'page_view', user: 'user_789', page: '/dashboard', element: 'root', time: '8s ago' },
  { id: '4', type: 'click', user: 'user_321', page: '/products', element: 'btn-add-cart', time: '12s ago' },
  { id: '5', type: 'conversion', user: 'user_654', page: '/success', element: 'btn-start', time: '15s ago' },
]

const churnRiskData = [
  { risk: 'High', count: 234, color: '#ef4444' },
  { risk: 'Medium', count: 567, color: '#f59e0b' },
  { risk: 'Low', count: 1245, color: '#10b981' },
]

export default function Dashboard() {
  const { 
    totalEvents, 
    uniqueUsers, 
    avgSessionDuration, 
    conversionRate,
    setMetrics,
    addEvent 
  } = useAnalyticsStore()
  
  const [isConnected, setIsConnected] = useState(false)
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date())

  // Initialize WebSocket connection - call at top level (not inside useEffect)
  const ws = useWebSocket({
    url: process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8081',
    onMessage: (data) => {
      addEvent(data)
      setLastUpdate(new Date())
    },
    onConnect: () => setIsConnected(true),
    onDisconnect: () => setIsConnected(false),
  })

  // Update metrics periodically (simulated)
  useEffect(() => {
    const interval = setInterval(() => {
      setMetrics({
        totalEvents: Math.floor(Math.random() * 50000) + 100000,
        uniqueUsers: Math.floor(Math.random() * 5000) + 15000,
        avgSessionDuration: Math.floor(Math.random() * 120) + 180,
        conversionRate: (Math.random() * 3 + 2).toFixed(2),
      })
    }, 5000)

    return () => clearInterval(interval)
  }, [setMetrics])

  const StatCard = ({ 
    title, 
    value, 
    icon: Icon, 
    trend, 
    trendValue,
    color 
  }: { 
    title: string
    value: string | number
    icon: React.ElementType
    trend?: 'up' | 'down'
    trendValue?: string
    color: string
  }) => (
    <div className="glass rounded-xl p-6 hover:scale-[1.02] transition-transform duration-300">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">{title}</p>
          <p className="text-3xl font-bold">{value}</p>
        </div>
        <div className={`p-3 rounded-lg ${color}`}>
          <Icon className="w-6 h-6 text-white" />
        </div>
      </div>
      {trend && (
        <div className="flex items-center mt-4 gap-1">
          {trend === 'up' ? (
            <ArrowUpRight className="w-4 h-4 text-success" />
          ) : (
            <ArrowDownRight className="w-4 h-4 text-error" />
          )}
          <span className={`text-sm ${trend === 'up' ? 'text-success' : 'text-error'}`}>
            {trendValue}
          </span>
          <span className="text-sm text-muted-foreground">vs last hour</span>
        </div>
      )}
    </div>
  )

  return (
    <div className="min-h-screen gradient-bg p-6">
      {/* Header */}
      <header className="mb-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-primary to-info bg-clip-text text-transparent">
              Polyglot Analytics
            </h1>
            <p className="text-muted-foreground mt-2 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-success live-indicator"></span>
              Real-time user behavior intelligence
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="w-4 h-4" />
              <span suppressHydrationWarning>Last update: {lastUpdate.toLocaleTimeString('en-US', { hour12: false })}</span>
            </div>
            <div className={`px-3 py-1 rounded-full text-sm ${
              isConnected 
                ? 'bg-success/20 text-success' 
                : 'bg-error/20 text-error'
            }`}>
              {isConnected ? '● Live' : '○ Disconnected'}
            </div>
            <button className="p-2 rounded-lg bg-secondary hover:bg-secondary/80 transition-colors">
              <RefreshCw className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <StatCard
          title="Total Events"
          value={totalEvents.toLocaleString()}
          icon={Activity}
          trend="up"
          trendValue="+12.5%"
          color="bg-primary"
        />
        <StatCard
          title="Unique Users"
          value={uniqueUsers.toLocaleString()}
          icon={Users}
          trend="up"
          trendValue="+8.3%"
          color="bg-info"
        />
        <StatCard
          title="Avg. Session"
          value={`${avgSessionDuration}s`}
          icon={Clock}
          trend="down"
          trendValue="-2.1%"
          color="bg-warning"
        />
        <StatCard
          title="Conversion Rate"
          value={`${conversionRate}%`}
          icon={TrendingUp}
          trend="up"
          trendValue="+0.8%"
          color="bg-success"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Events Over Time */}
        <div className="lg:col-span-2 glass rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              <Zap className="w-5 h-5 text-primary" />
              Events Over Time
            </h2>
            <div className="flex gap-2">
              <button className="px-3 py-1 text-sm bg-primary/20 text-primary rounded-lg">Hourly</button>
              <button className="px-3 py-1 text-sm bg-secondary text-muted-foreground rounded-lg">Daily</button>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyData}>
                <defs>
                  <linearGradient id="colorEvents" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.3)" />
                <XAxis dataKey="time" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px'
                  }} 
                />
                <Area 
                  type="monotone" 
                  dataKey="events" 
                  stroke="#3b82f6" 
                  strokeWidth={2}
                  fillOpacity={1} 
                  fill="url(#colorEvents)" 
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Event Types Pie Chart */}
        <div className="glass rounded-xl p-6">
          <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
            <MousePointer className="w-5 h-5 text-info" />
            Event Types
          </h2>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={eventTypesData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {eventTypesData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px'
                  }} 
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4">
            {eventTypesData.map((item) => (
              <div key={item.name} className="flex items-center gap-2 text-sm">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-muted-foreground">{item.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live Events Feed */}
        <div className="glass rounded-xl p-6">
          <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
            <Activity className="w-5 h-5 text-success" />
            Live Events
            <span className="w-2 h-2 rounded-full bg-success live-indicator"></span>
          </h2>
          <div className="space-y-3">
            {recentEvents.map((event) => (
              <div 
                key={event.id} 
                className="flex items-center justify-between p-3 bg-secondary/50 rounded-lg hover:bg-secondary/70 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-2 h-2 rounded-full ${
                    event.type === 'error' ? 'bg-error' :
                    event.type === 'conversion' ? 'bg-success' :
                    event.type === 'click' ? 'bg-primary' : 'bg-info'
                  }`} />
                  <div>
                    <p className="text-sm font-medium">{event.type.replace('_', ' ')}</p>
                    <p className="text-xs text-muted-foreground">{event.page}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">{event.user}</p>
                  <p className="text-xs text-muted-foreground">{event.time}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Churn Risk Distribution */}
        <div className="glass rounded-xl p-6">
          <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-warning" />
            Churn Risk Analysis
          </h2>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={churnRiskData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.3)" />
                <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <YAxis type="category" dataKey="risk" stroke="hsl(var(--muted-foreground))" fontSize={12} width={60} />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px'
                  }} 
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {churnRiskData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 p-3 bg-warning/10 rounded-lg border border-warning/20">
            <p className="text-sm text-warning flex items-center gap-2">
              <Brain className="w-4 h-4" />
              AI Prediction: 234 users at high risk
            </p>
          </div>
        </div>

        {/* Geographic Distribution */}
        <div className="glass rounded-xl p-6">
          <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
            <Globe className="w-5 h-5 text-info" />
            Top Countries
          </h2>
          <div className="space-y-3">
            {countryData.map((country, index) => (
              <div key={country.country} className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground w-6">{index + 1}</span>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium">{country.country}</span>
                    <span className="text-xs text-muted-foreground">
                      {country.events.toLocaleString()} ({country.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 bg-secondary rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-primary to-info rounded-full"
                      style={{ width: `${country.percentage}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AI Insights Section */}
      <div className="mt-8 glass rounded-xl p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Brain className="w-5 h-5 text-primary" />
            AI-Powered Insights
          </h2>
          <button className="flex items-center gap-2 px-4 py-2 bg-primary/20 text-primary rounded-lg hover:bg-primary/30 transition-colors">
            Generate New Analysis
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-4 bg-error/10 rounded-lg border border-error/20">
            <div className="flex items-center gap-2 text-error mb-2">
              <AlertTriangle className="w-4 h-4" />
              <span className="font-semibold">High Churn Risk</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Checkout button failing on Safari causing 12% churn increase in UK region. 
              Consider fixing the payment form validation.
            </p>
          </div>
          <div className="p-4 bg-warning/10 rounded-lg border border-warning/20">
            <div className="flex items-center gap-2 text-warning mb-2">
              <TrendingUp className="w-4 h-4" />
              <span className="font-semibold">Conversion Opportunity</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Users who view pricing page 3+ times convert 2.5x higher. 
              Consider retargeting campaign.
            </p>
          </div>
          <div className="p-4 bg-success/10 rounded-lg border border-success/20">
            <div className="flex items-center gap-2 text-success mb-2">
              <BarChart3 className="w-4 h-4" />
              <span className="font-semibold">Performance Win</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Page load time reduced by 40% after image optimization. 
              Bounce rate decreased by 15%.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
