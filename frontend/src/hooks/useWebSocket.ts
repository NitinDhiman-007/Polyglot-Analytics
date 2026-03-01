import { useEffect, useRef, useCallback, useState } from 'react'

interface WebSocketOptions {
  url: string
  onMessage?: (data: any) => void
  onConnect?: () => void
  onDisconnect?: () => void
  reconnectAttempts?: number
  reconnectInterval?: number
}

interface WebSocketHook {
  disconnect: () => void
  send: (data: any) => void
  isConnected: boolean
}

export function useWebSocket(options: WebSocketOptions): WebSocketHook {
  const { 
    url, 
    onMessage, 
    onConnect, 
    onDisconnect,
    reconnectAttempts = 5,
    reconnectInterval = 3000
  } = options

  const wsRef = useRef<WebSocket | null>(null)
  const attemptsRef = useRef(0)
  const [isConnected, setIsConnected] = useState(false)

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      return
    }

    const ws = new WebSocket(url)
    wsRef.current = ws

    ws.onopen = () => {
      console.log('WebSocket connected')
      setIsConnected(true)
      attemptsRef.current = 0
      onConnect?.()
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        onMessage?.(data)
      } catch (error) {
        console.error('Failed to parse WebSocket message:', error)
      }
    }

    ws.onclose = () => {
      console.log('WebSocket disconnected')
      setIsConnected(false)
      onDisconnect?.()

      // Attempt reconnection
      if (attemptsRef.current < reconnectAttempts) {
        attemptsRef.current++
        console.log(`Reconnecting... Attempt ${attemptsRef.current}`)
        setTimeout(connect, reconnectInterval)
      }
    }

    ws.onerror = (error) => {
      console.error('WebSocket error:', error)
    }
  }, [url, onMessage, onConnect, onDisconnect, reconnectAttempts, reconnectInterval])

  const disconnect = useCallback(() => {
    attemptsRef.current = reconnectAttempts // Prevent reconnection
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
  }, [reconnectAttempts])

  const send = useCallback((data: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data))
    }
  }, [])

  useEffect(() => {
    connect()

    return () => {
      disconnect()
    }
  }, [connect, disconnect])

  return {
    disconnect,
    send,
    isConnected
  }
}
