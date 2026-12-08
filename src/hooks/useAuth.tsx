import { useState, useEffect, createContext, useContext, type ReactNode } from 'react';
import type { User, AuthResponse } from '../types';
import { authApi } from '../services/api';
import { webSocketService } from '../services/websocket';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (apiKey: string, apiSecret: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
  kiteConnected: boolean;
  connectKite: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [kiteConnected, setKiteConnected] = useState(false);

  useEffect(() => {
    // Check if user is logged in on app start
    const token = localStorage.getItem('authToken');
    const userData = localStorage.getItem('userData');
    
    if (token && userData) {
      try {
        setUser(JSON.parse(userData));
        setKiteConnected(true);
      } catch (error) {
        localStorage.removeItem('authToken');
        localStorage.removeItem('userData');
      }
    }
    setLoading(false);
  }, []);

  const login = async (apiKey: string, apiSecret: string) => {
    setLoading(true);
    try {
      const response: AuthResponse = await authApi.login({ apiKey, apiSecret });
      
      if (response.success && response.token && response.userId && response.userName) {
        const userData: User = {
          id: response.userId,
          username: response.userName,
          email: 'demo@example.com',
          apiKey: apiKey,
          kiteUserId: response.userId,
          kiteAccessToken: response.token,
          isActive: true
        };
        
        localStorage.setItem('authToken', response.token);
        localStorage.setItem('userData', JSON.stringify(userData));
        
        setUser(userData);
        setKiteConnected(true);
        
        // Connect to WebSocket after successful authentication
        try {
          await webSocketService.connect();
        } catch (wsError) {
          console.warn('WebSocket connection failed:', wsError);
        }
      } else {
        throw new Error(response.message || 'Login failed');
      }
    } catch (error) {
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('authToken');
    localStorage.removeItem('userData');
    setUser(null);
    setKiteConnected(false);
    webSocketService.disconnect();
  };

  const connectKite = () => {
    // Mock Kite connection for demo
    const mockKiteUrl = 'https://kite.trade/connect/login?api_key=demo_api_key&v=3';
    window.open(mockKiteUrl, '_blank');
    
    // Simulate successful connection after a delay
    setTimeout(() => {
      setKiteConnected(true);
    }, 2000);
  };

  const value: AuthContextType = {
    user,
    loading,
    login,
    logout,
    isAuthenticated: !!user,
    kiteConnected,
    connectKite,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
