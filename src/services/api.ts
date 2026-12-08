import axios, { type AxiosResponse } from 'axios';
import type { ApiResponse, AuthResponse, LoginRequest, OrderRequest, TradeOrder, Position } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api';

// Create axios instance with default config
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor for error handling
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('authToken');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// Auth API
export const authApi = {
  login: async (credentials: LoginRequest): Promise<AuthResponse> => {
    const response: AxiosResponse<AuthResponse> = await apiClient.post('/auth/login', credentials);
    return response.data;
  },

  register: async (userData: LoginRequest & { email?: string }): Promise<AuthResponse> => {
    const response: AxiosResponse<AuthResponse> = await apiClient.post('/auth/register', userData);
    return response.data;
  },

  kiteCallback: async (requestToken: string): Promise<ApiResponse<any>> => {
    const response: AxiosResponse<ApiResponse<any>> = await apiClient.post('/auth/kite-callback', {
      requestToken,
    });
    return response.data;
  },

  profile: async (): Promise<ApiResponse<any>> => {
    const response: AxiosResponse<ApiResponse<any>> = await apiClient.get('/auth/profile');
    return response.data;
  },
};

// Trading API
export const tradingApi = {
  placeOrder: async (order: OrderRequest): Promise<ApiResponse<TradeOrder>> => {
    const response: AxiosResponse<ApiResponse<TradeOrder>> = await apiClient.post('/trading/orders', order);
    return response.data;
  },

  getOrders: async (): Promise<ApiResponse<TradeOrder[]>> => {
    const response: AxiosResponse<ApiResponse<TradeOrder[]>> = await apiClient.get('/trading/orders');
    return response.data;
  },

  cancelOrder: async (orderId: number): Promise<ApiResponse<TradeOrder>> => {
    const response: AxiosResponse<ApiResponse<TradeOrder>> = await apiClient.delete(`/trading/orders/${orderId}`);
    return response.data;
  },

  getPositions: async (): Promise<ApiResponse<Position[]>> => {
    const response: AxiosResponse<ApiResponse<Position[]>> = await apiClient.get('/trading/positions');
    return response.data;
  },

  closePosition: async (positionId: number): Promise<ApiResponse<void>> => {
    const response: AxiosResponse<ApiResponse<void>> = await apiClient.post(`/trading/positions/${positionId}/close`);
    return response.data;
  },

  updateStopLoss: async (positionId: number, stopLossData: {
    stopLossPrice?: number;
    trailingStopLossPercentage?: number;
    trailingStopLossAmount?: number;
  }): Promise<ApiResponse<Position>> => {
    const response: AxiosResponse<ApiResponse<Position>> = await apiClient.put(
      `/trading/positions/${positionId}/stop-loss`,
      stopLossData
    );
    return response.data;
  },
};

// Market Data API
export const marketDataApi = {
  getQuotes: async (instruments: string[]): Promise<ApiResponse<Record<string, any>>> => {
    const response: AxiosResponse<ApiResponse<Record<string, any>>> = await apiClient.post('/market/quotes', {
      instruments,
    });
    return response.data;
  },

  searchInstruments: async (query: string): Promise<ApiResponse<any[]>> => {
    const response: AxiosResponse<ApiResponse<any[]>> = await apiClient.get(`/market/instruments/search?q=${query}`);
    return response.data;
  },
};

export default apiClient;
