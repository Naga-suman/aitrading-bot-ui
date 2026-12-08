import { useState, useEffect, useCallback } from 'react';
import type { Position, TradeOrder, MarketDataUpdate } from '../types';
import { tradingApi } from '../services/api';
import { webSocketService } from '../services/websocket';

export const usePositions = () => {
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPositions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await tradingApi.getPositions();
      if (response.success && response.data) {
        setPositions(response.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch positions');
    } finally {
      setLoading(false);
    }
  }, []);

  const closePosition = useCallback(async (positionId: number) => {
    try {
      const response = await tradingApi.closePosition(positionId);
      if (response.success) {
        setPositions(prev => prev.filter(p => p.id !== positionId));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close position');
    }
  }, []);

  const updateStopLoss = useCallback(async (
    positionId: number, 
    stopLossData: {
      stopLossPrice?: number;
      trailingStopLossPercentage?: number;
      trailingStopLossAmount?: number;
    }
  ) => {
    try {
      const response = await tradingApi.updateStopLoss(positionId, stopLossData);
      if (response.success && response.data) {
        setPositions(prev => 
          prev.map(p => p.id === positionId ? response.data! : p)
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stop loss');
    }
  }, []);

  useEffect(() => {
    fetchPositions();
  }, [fetchPositions]);

  return {
    positions,
    loading,
    error,
    refetch: fetchPositions,
    closePosition,
    updateStopLoss,
  };
};

export const useOrders = () => {
  const [orders, setOrders] = useState<TradeOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await tradingApi.getOrders();
      if (response.success && response.data) {
        setOrders(response.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch orders');
    } finally {
      setLoading(false);
    }
  }, []);

  const cancelOrder = useCallback(async (orderId: number) => {
    try {
      const response = await tradingApi.cancelOrder(orderId);
      if (response.success && response.data) {
        setOrders(prev => 
          prev.map(o => o.id === orderId ? response.data! : o)
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel order');
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  return {
    orders,
    loading,
    error,
    refetch: fetchOrders,
    cancelOrder,
  };
};

export const useMarketData = (symbols: string[]) => {
  const [marketData, setMarketData] = useState<Map<string, MarketDataUpdate>>(new Map());
  const [subscribedSymbols, setSubscribedSymbols] = useState<Set<string>>(new Set());

  const subscribeToSymbol = useCallback((symbol: string) => {
    if (!subscribedSymbols.has(symbol) && webSocketService.isConnected()) {
      webSocketService.subscribeToMarketData(symbol, (data: MarketDataUpdate) => {
        setMarketData(prev => new Map(prev.set(symbol, data)));
      });
      setSubscribedSymbols(prev => new Set(prev.add(symbol)));
    }
  }, [subscribedSymbols]);

  const unsubscribeFromSymbol = useCallback((symbol: string) => {
    if (subscribedSymbols.has(symbol)) {
      webSocketService.unsubscribeFromMarketData(symbol);
      setSubscribedSymbols(prev => {
        const newSet = new Set(prev);
        newSet.delete(symbol);
        return newSet;
      });
      setMarketData(prev => {
        const newMap = new Map(prev);
        newMap.delete(symbol);
        return newMap;
      });
    }
  }, [subscribedSymbols]);

  useEffect(() => {
    symbols.forEach(symbol => {
      if (!subscribedSymbols.has(symbol)) {
        subscribeToSymbol(symbol);
      }
    });

    return () => {
      symbols.forEach(symbol => {
        unsubscribeFromSymbol(symbol);
      });
    };
  }, [symbols, subscribeToSymbol, unsubscribeFromSymbol]);

  return {
    marketData,
    subscribedSymbols,
    subscribeToSymbol,
    unsubscribeFromSymbol,
  };
};
