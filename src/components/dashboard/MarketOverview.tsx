import React from 'react';
import { useMarketData } from '../../hooks/useTradingData';
import { ArrowTrendingUpIcon, ArrowTrendingDownIcon } from '@heroicons/react/24/outline';

// Mock market instruments for demo
const POPULAR_INSTRUMENTS = [
  { token: '256265', symbol: 'RELIANCE', name: 'Reliance Industries Ltd' },
  { token: '408065', symbol: 'TCS', name: 'Tata Consultancy Services Ltd' },
  { token: '779521', symbol: 'INFY', name: 'Infosys Ltd' },
  { token: '225537', symbol: 'HDFCBANK', name: 'HDFC Bank Ltd' },
  { token: '2953217', symbol: 'NIFTY50', name: 'Nifty 50' },
];

const MarketOverview: React.FC = () => {
  const { marketData } = useMarketData(POPULAR_INSTRUMENTS.map(i => i.token));

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-gray-900">Market Overview</h3>
        <div className="text-sm text-gray-500">
          Last updated: {new Date().toLocaleTimeString()}
        </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {POPULAR_INSTRUMENTS.map((instrument) => {
          const data = marketData.get(instrument.token);
          const price = data?.lastPrice ?? 100 + Math.random() * 50; // Mock price
          const change = data?.change ?? (Math.random() - 0.5) * 10;
          const changePercent = data?.changePercentage ?? (change / price) * 100;
          
          return (
            <div
              key={instrument.token}
              className="p-4 rounded-lg border border-gray-200 hover:border-gray-300 transition-colors"
            >
              <div className="flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-medium text-gray-900 truncate">
                    {instrument.symbol}
                  </h4>
                  <p className="text-xs text-gray-500 truncate">
                    {instrument.name}
                  </p>
                </div>
                <div className={`flex items-center ${changePercent >= 0 ? 'text-success-600' : 'text-danger-600'}`}>
                  {changePercent >= 0 ? (
                    <ArrowTrendingUpIcon className="h-4 w-4" />
                  ) : (
                    <ArrowTrendingDownIcon className="h-4 w-4" />
                  )}
                </div>
              </div>
              
              <div className="mt-2">
                <div className="text-lg font-semibold text-gray-900">
                  ₹{price.toFixed(2)}
                </div>
                <div className={`text-sm ${changePercent >= 0 ? 'text-success-600' : 'text-danger-600'}`}>
                  {change >= 0 ? '+' : ''}{change.toFixed(2)} ({changePercent >= 0 ? '+' : ''}{changePercent.toFixed(2)}%)
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default MarketOverview;
