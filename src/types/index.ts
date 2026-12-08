// Trading Types
export interface Position {
  id: number;
  instrumentToken: string;
  tradingSymbol: string;
  exchange: string;
  quantity: number;
  averagePrice: number;
  currentPrice: number;
  lastPriceUpdate: string;
  pnl: number;
  pnlPercentage: number;
  positionType: 'BUY' | 'SELL';
  stopLossPrice?: number;
  trailingStopLossPercentage?: number;
  trailingStopLossAmount?: number;
  highestPriceReached?: number;
  trailingStopLossPrice?: number;
  isTrailingActive: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TradeOrder {
  id: number;
  kiteOrderId?: string;
  instrumentToken: string;
  tradingSymbol: string;
  exchange: string;
  transactionType: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SLM';
  quantity: number;
  price?: number;
  triggerPrice?: number;
  product: 'CNC' | 'MIS' | 'NRML';
  validity: 'DAY' | 'IOC';
  status: 'OPEN' | 'COMPLETE' | 'CANCELLED' | 'REJECTED' | 'MODIFIED';
  filledQuantity: number;
  pendingQuantity: number;
  averagePrice?: number;
  statusMessage?: string;
  orderTimestamp: string;
  exchangeTimestamp?: string;
}

export interface OrderRequest {
  instrumentToken: string;
  tradingSymbol: string;
  exchange: string;
  transactionType: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SLM';
  quantity: number;
  price?: number;
  triggerPrice?: number;
  disclosedQuantity?: number;
  product: 'CNC' | 'MIS' | 'NRML';
  validity: 'DAY' | 'IOC';
  stopLossPrice?: number;
  trailingStopLossPercentage?: number;
  trailingStopLossAmount?: number;
}

export interface MarketDataUpdate {
  instrumentToken: string;
  tradingSymbol: string;
  lastPrice: number;
  change: number;
  changePercentage: number;
  volume: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  closePrice: number;
  timestamp: string;
}

export interface User {
  id: number;
  username: string;
  kiteUserId?: string;
  kiteConnected: boolean;
  totalCapital: number;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  username: string;
  kiteConnected: boolean;
  kiteLoginUrl?: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

// WebSocket Message Types
export interface WebSocketMessage {
  type: 'MARKET_DATA' | 'POSITION_UPDATE' | 'ORDER_UPDATE' | 'ERROR';
  payload: any;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: Record<string, string>;
}

// Component Props Types
export interface DashboardProps {
  user: User;
}

export interface PositionCardProps {
  position: Position;
  onClose: (positionId: number) => void;
  onUpdateStopLoss: (positionId: number, stopLossData: Partial<Position>) => void;
}

export interface OrderFormProps {
  onSubmit: (order: OrderRequest) => void;
  loading?: boolean;
}

export interface MarketDataCardProps {
  marketData: MarketDataUpdate;
  isSubscribed: boolean;
  onToggleSubscription: (instrumentToken: string) => void;
}
