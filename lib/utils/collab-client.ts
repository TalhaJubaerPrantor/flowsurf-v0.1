/**
 * Collaboration Client (WebSocket)
 * 
 * Lightweight WebSocket client for broadcasting state deltas and presence.
 * Supports automatic reconnection and message queueing.
 * 
 * Server requirements:
 * - Accept JSON messages: { type, payload, clientId, timestamp }
 * - Validate and rebroadcast to other clients
 * - Handle presence messages (join/leave/update)
 */

export type CollabMessageType =
  | 'PATCH_STATE'
  | 'PRESENCE_JOIN'
  | 'PRESENCE_LEAVE'
  | 'PRESENCE_UPDATE'
  | 'SYNC_REQUEST'
  | 'SYNC_RESPONSE'
  | 'PING'
  | 'PONG'

export interface CollabMessage<T = unknown> {
  type: CollabMessageType
  payload: T
  clientId: string
  timestamp: number
  messageId?: string
}

export interface CollabClientConfig {
  url: string
  clientId: string
  reconnectInterval?: number
  reconnectMaxAttempts?: number
  heartbeatInterval?: number
  debug?: boolean
}

export type MessageHandler<T = unknown> = (message: CollabMessage<T>) => void

export class CollabClient {
  private socket: WebSocket | null = null
  private config: Required<CollabClientConfig>
  private messageHandlers: Map<CollabMessageType, Set<MessageHandler<any>>> = new Map()
  private messageQueue: CollabMessage[] = []
  private reconnectAttempts = 0
  private reconnectTimer: NodeJS.Timeout | null = null
  private heartbeatTimer: NodeJS.Timeout | null = null
  private isIntentionalClose = false

  constructor(config: CollabClientConfig) {
    this.config = {
      reconnectInterval: 1000,
      reconnectMaxAttempts: 10,
      heartbeatInterval: 30000,
      debug: false,
      ...config
    }
  }

  /**
   * Connect to WebSocket server
   */
  connect(): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.log('Already connected')
      return
    }

    this.isIntentionalClose = false

    try {
      this.socket = new WebSocket(this.config.url)

      this.socket.addEventListener('open', this.handleOpen.bind(this))
      this.socket.addEventListener('message', this.handleMessage.bind(this))
      this.socket.addEventListener('close', this.handleClose.bind(this))
      this.socket.addEventListener('error', this.handleError.bind(this))
    } catch (error) {
      this.log('Connection error:', error)
      this.scheduleReconnect()
    }
  }

  /**
   * Disconnect from WebSocket server
   */
  disconnect(): void {
    this.isIntentionalClose = true
    this.clearTimers()

    if (this.socket) {
      this.socket.close(1000, 'Client disconnect')
      this.socket = null
    }
  }

  /**
   * Send a message to the server
   */
  send<T = unknown>(type: CollabMessageType, payload: T): void {
    const message: CollabMessage<T> = {
      type,
      payload,
      clientId: this.config.clientId,
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    }

    if (this.socket?.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify(message))
        this.log('Sent:', message)
      } catch (error) {
        this.log('Send error:', error)
        this.queueMessage(message)
      }
    } else {
      this.queueMessage(message)
    }
  }

  /**
   * Subscribe to messages of a specific type
   */
  on<T = unknown>(type: CollabMessageType, handler: MessageHandler<T>): () => void {
    if (!this.messageHandlers.has(type)) {
      this.messageHandlers.set(type, new Set())
    }

    this.messageHandlers.get(type)!.add(handler)

    // Return unsubscribe function
    return () => {
      const handlers = this.messageHandlers.get(type)
      if (handlers) {
        handlers.delete(handler)
      }
    }
  }

  /**
   * Broadcast state patch
   */
  broadcastPatch(path: string, delta: unknown): void {
    this.send('PATCH_STATE', { path, delta })
  }

  /**
   * Send presence update
   */
  updatePresence(presence: unknown): void {
    this.send('PRESENCE_UPDATE', presence)
  }

  /**
   * Request full state sync
   */
  requestSync(): void {
    this.send('SYNC_REQUEST', {})
  }

  /**
   * Get connection state
   */
  getState(): 'connecting' | 'open' | 'closing' | 'closed' {
    if (!this.socket) return 'closed'

    switch (this.socket.readyState) {
      case WebSocket.CONNECTING: return 'connecting'
      case WebSocket.OPEN: return 'open'
      case WebSocket.CLOSING: return 'closing'
      case WebSocket.CLOSED: return 'closed'
      default: return 'closed'
    }
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN
  }

  // Private methods

  private handleOpen(): void {
    this.log('Connected')
    this.reconnectAttempts = 0

    // Send join presence
    this.send('PRESENCE_JOIN', {
      clientId: this.config.clientId,
      timestamp: Date.now()
    })

    // Flush queued messages
    this.flushMessageQueue()

    // Start heartbeat
    this.startHeartbeat()
  }

  private handleMessage(event: MessageEvent): void {
    try {
      const message = JSON.parse(event.data) as CollabMessage
      this.log('Received:', message)

      // Handle PONG
      if (message.type === 'PONG') {
        return
      }

      // Dispatch to handlers
      const handlers = this.messageHandlers.get(message.type)
      if (handlers) {
        handlers.forEach(handler => {
          try {
            handler(message)
          } catch (error) {
            this.log('Handler error:', error)
          }
        })
      }
    } catch (error) {
      this.log('Message parse error:', error)
    }
  }

  private handleClose(event: CloseEvent): void {
    this.log('Disconnected:', event.code, event.reason)

    this.clearTimers()

    if (!this.isIntentionalClose) {
      this.scheduleReconnect()
    }
  }

  private handleError(event: Event): void {
    this.log('Error:', event)
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.config.reconnectMaxAttempts) {
      this.log('Max reconnect attempts reached')
      return
    }

    this.reconnectAttempts++
    const delay = this.config.reconnectInterval * this.reconnectAttempts

    this.log(`Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`)

    this.reconnectTimer = setTimeout(() => {
      this.connect()
    }, delay)
  }

  private queueMessage(message: CollabMessage): void {
    this.messageQueue.push(message)
    this.log('Queued message:', message.type)
  }

  private flushMessageQueue(): void {
    if (this.messageQueue.length === 0) return

    this.log(`Flushing ${this.messageQueue.length} queued messages`)

    while (this.messageQueue.length > 0) {
      const message = this.messageQueue.shift()!
      try {
        this.socket?.send(JSON.stringify(message))
      } catch (error) {
        this.log('Failed to flush message:', error)
        this.messageQueue.unshift(message)
        break
      }
    }
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.send('PING', {})
      }
    }, this.config.heartbeatInterval)
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  private generateMessageId(): string {
    return `${this.config.clientId}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  }

  private log(...args: unknown[]): void {
    if (this.config.debug) {
      console.log('[CollabClient]', ...args)
    }
  }
}

/**
 * Usage Example:
 * 
 * ```tsx
 * import { CollabClient } from './utils/collab-client'
 * import { useFocusModeStore } from './stores/focus-mode-store'
 * 
 * // Initialize client
 * const collab = new CollabClient({
 *   url: 'ws://localhost:3001/collab',
 *   clientId: getUserId(), // or generate unique ID
 *   debug: true
 * })
 * 
 * // Connect
 * collab.connect()
 * 
 * // Subscribe to state patches
 * collab.on('PATCH_STATE', (message) => {
 *   const { path, delta } = message.payload
 *   
 *   // Apply patch to local store
 *   if (path === 'focusMode') {
 *     useFocusModeStore.setState(delta)
 *   }
 * })
 * 
 * // Subscribe to presence updates
 * collab.on('PRESENCE_UPDATE', (message) => {
 *   console.log('User presence:', message.payload)
 * })
 * 
 * // Broadcast local changes
 * const unsubscribe = useFocusModeStore.subscribe(
 *   (state) => state.expandedNodes,
 *   (expandedNodes) => {
 *     collab.broadcastPatch('focusMode', { expandedNodes })
 *   }
 * )
 * 
 * // Cleanup on unmount
 * useEffect(() => {
 *   return () => {
 *     unsubscribe()
 *     collab.disconnect()
 *   }
 * }, [])
 * ```
 * 
 * Server Requirements (Node.js + ws example):
 * 
 * ```js
 * const WebSocket = require('ws')
 * const wss = new WebSocket.Server({ port: 3001 })
 * 
 * const clients = new Map()
 * 
 * wss.on('connection', (ws) => {
 *   let clientId = null
 *   
 *   ws.on('message', (data) => {
 *     const message = JSON.parse(data)
 *     
 *     if (message.type === 'PRESENCE_JOIN') {
 *       clientId = message.clientId
 *       clients.set(clientId, ws)
 *     }
 *     
 *     // Rebroadcast to all other clients
 *     clients.forEach((client, id) => {
 *       if (id !== clientId && client.readyState === WebSocket.OPEN) {
 *         client.send(data)
 *       }
 *     })
 *   })
 *   
 *   ws.on('close', () => {
 *     if (clientId) {
 *       clients.delete(clientId)
 *     }
 *   })
 * })
 * ```
 */
