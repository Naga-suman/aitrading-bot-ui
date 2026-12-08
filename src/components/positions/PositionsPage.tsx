import React from 'react';
import { usePositions } from '../../hooks/useTradingData';
import PositionCard from './PositionCard';

const PositionsPage: React.FC = () => {
  const { positions, loading, error, closePosition, updateStopLoss } = usePositions();

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card text-center">
        <div className="text-danger-600 mb-4">Error loading positions: {error}</div>
        <button onClick={() => window.location.reload()} className="btn-primary">
          Retry
        </button>
      </div>
    );
  }

  const activePositions = positions.filter(p => p.isActive);
  const totalPnL = activePositions.reduce((sum, position) => sum + position.pnl, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Positions</h1>
          <p className="text-gray-600">Monitor and manage your trading positions</p>
        </div>
        
        <div className="text-right">
          <p className="text-sm text-gray-500">Total P&L</p>
          <p className={`text-xl font-bold ${totalPnL >= 0 ? 'text-success-600' : 'text-danger-600'}`}>
            ₹{totalPnL.toFixed(2)}
          </p>
        </div>
      </div>

      <div className="grid gap-4">
        {activePositions.length > 0 ? (
          activePositions.map((position) => (
            <PositionCard
              key={position.id}
              position={position}
              onClose={closePosition}
              onUpdateStopLoss={updateStopLoss}
            />
          ))
        ) : (
          <div className="card text-center py-12">
            <div className="text-gray-500 mb-4">No active positions</div>
            <p className="text-sm text-gray-400">
              Your active positions will appear here once you start trading.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default PositionsPage;
