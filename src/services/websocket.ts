import type { MarketDataUpdate } from '../types';

interface WebSocketMessageData {
  type: string;
  data?: any;
  symbols?: string[];
  message?: string;
  timestamp?: number;
}

class WebSocketService {
  private socket: WebSocket | null = null;
  private reconnectDelay = 5000;
  private maxReconnectAttempts = 5;
  private reconnectAttempts = 0;
  private eventListeners: Map<string, ((data: any) => void)[]> = new Map();
  private subscribedSymbols: Set<string> = new Set();
  private reconnectTimer: number | null = null;
  private pingInterval: number | null = null;

  constructor(private url: string = 'ws://localhost:8080/ws/market-data') {}

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }

      try {
        this.socket = new WebSocket(this.url);

        this.socket.onopen = () => {
          console.log('[WebSocket] Connected successfully');
          this.reconnectAttempts = 0;
          this.startPing();
          resolve();
        };

        this.socket.onmessage = (event) => {
          this.handleMessage(event.data);
        };

        this.socket.onerror = (error) => {
          console.error('[WebSocket] Error:', error);
          reject(error);
        };

        this.socket.onclose = (event) => {
          console.log('[WebSocket] Connection closed:', event.code, event.reason);
          this.stopPing();
          this.handleDisconnection();
        };

      } catch (error) {
        console.error('[WebSocket] Connection failed:', error);
        reject(error);
      }
    });
  }

  private handleMessage(data: string) {
    try {
      const message: WebSocketMessageData = JSON.parse(data);
      
      switch (message.type) {
        case 'market_data':
          this.notifyListeners('marketData', message.data);
          break;
        case 'subscription_confirmed':
          console.log('[WebSocket] Subscription confirmed for:', message.symbols);
          break;
        case 'pong':
          // Handle pong response
          break;
        case 'error':
          console.error('[WebSocket] Server error:', message.message);
          this.notifyListeners('error', message.message);
          break;
        default:
          console.warn('[WebSocket] Unknown message type:', message.type);
      }
    } catch (error) {
      console.error('[WebSocket] Failed to parse message:', error);
    }
  }

  private notifyListeners(event: string, data: any) {
    const listeners = this.eventListeners.get(event) || [];
    listeners.forEach(callback => {
      try {
        callback(data);
      } catch (error) {
        console.error(`[WebSocket] Error in ${event} listener:`, error);
      }
    });
  }

  subscribeToMarketData(symbols: string | string[], callback: (data: MarketDataUpdate) => void): void {
    const symbolList = Array.isArray(symbols) ? symbols : [symbols];
    
    // Add to local subscriptions
    symbolList.forEach(symbol => this.subscribedSymbols.add(symbol));
    
    // Add listener
    this.addEventListener('marketData', callback);
    
    // Send subscription message if connected
    if (this.isConnected()) {
      this.sendMessage({
        type: 'subscribe',
        symbols: symbolList
      });
    }
  }

  unsubscribeFromMarketData(symbols: string | string[]): void {
    const symbolList = Array.isArray(symbols) ? symbols : [symbols];
    
    // Remove from local subscriptions
    symbolList.forEach(symbol => this.subscribedSymbols.delete(symbol));
    
    // Send unsubscribe message if connected
    if (this.isConnected()) {
      this.sendMessage({
        type: 'unsubscribe',
        symbols: symbolList
      });
    }
  }

  addEventListener(event: string, callback: (data: any) => void): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event)!.push(callback);
  }

  removeEventListener(event: string, callback: (data: any) => void): void {
    const listeners = this.eventListeners.get(event) || [];
    const index = listeners.indexOf(callback);
    if (index > -1) {
      listeners.splice(index, 1);
    }
  }

  private sendMessage(message: WebSocketMessageData): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    } else {
      console.warn('[WebSocket] Cannot send message - not connected');
    }
  }

  private startPing(): void {
    this.pingInterval = window.setInterval(() => {
      if (this.isConnected()) {
        this.sendMessage({ type: 'ping' });
      }
    }, 30000); // Ping every 30 seconds
  }

  private stopPing(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private handleDisconnection(): void {
    this.stopPing();
    
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      console.log(`[WebSocket] Attempting to reconnect (${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
      
      this.reconnectTimer = window.setTimeout(() => {
        this.connect()
          .then(() => {
            // Re-subscribe to all symbols
            if (this.subscribedSymbols.size > 0) {
              this.sendMessage({
                type: 'subscribe',
                symbols: Array.from(this.subscribedSymbols)
              });
            }
          })
          .catch(error => {
            console.error('[WebSocket] Reconnection failed:', error);
          });
      }, this.reconnectDelay * this.reconnectAttempts);
    } else {
      console.error('[WebSocket] Max reconnection attempts reached');
      this.notifyListeners('maxReconnectAttemptsReached', null);
    }
  }

  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    
    this.stopPing();
    
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    
    this.eventListeners.clear();
    this.subscribedSymbols.clear();
    this.reconnectAttempts = 0;
  }

  isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  getConnectionState(): string {
    if (!this.socket) return 'DISCONNECTED';
    
    switch (this.socket.readyState) {
      case WebSocket.CONNECTING:
        return 'CONNECTING';
      case WebSocket.OPEN:
        return 'CONNECTED';
      case WebSocket.CLOSING:
        return 'CLOSING';
      case WebSocket.CLOSED:
        return 'DISCONNECTED';
      default:
        return 'UNKNOWN';
    }
  }
}

// Export singleton instance
export const webSocketService = new WebSocketService();
export default webSocketService;
