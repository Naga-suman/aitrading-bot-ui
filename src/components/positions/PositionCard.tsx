import React, { useState } from 'react';
import type { Position } from '../../types';
import {
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
  XMarkIcon, 
  CogIcon,
  ShieldCheckIcon 
} from '@heroicons/react/24/outline';

interface PositionCardProps {
  position: Position;
  onClose: (positionId: number) => void;
  onUpdateStopLoss: (positionId: number, stopLossData: Partial<Position>) => void;
  compact?: boolean;
}

const PositionCard: React.FC<PositionCardProps> = ({ 
  position, 
  onClose, 
  onUpdateStopLoss, 
  compact = false 
}) => {
  const [showStopLossForm, setShowStopLossForm] = useState(false);
  const [stopLossData, setStopLossData] = useState({
    stopLossPrice: position.stopLossPrice || '',
    trailingStopLossPercentage: position.trailingStopLossPercentage || '',
    trailingStopLossAmount: position.trailingStopLossAmount || '',
  });

  const isProfitable = position.pnl >= 0;
  const investmentValue = position.averagePrice * position.quantity;

  const handleStopLossSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const updateData: Partial<Position> = {};
    
    if (stopLossData.stopLossPrice) {
      updateData.stopLossPrice = parseFloat(stopLossData.stopLossPrice.toString());
    }
    if (stopLossData.trailingStopLossPercentage) {
      updateData.trailingStopLossPercentage = parseFloat(stopLossData.trailingStopLossPercentage.toString());
    }
    if (stopLossData.trailingStopLossAmount) {
      updateData.trailingStopLossAmount = parseFloat(stopLossData.trailingStopLossAmount.toString());
    }
    
    onUpdateStopLoss(position.id, updateData);
    setShowStopLossForm(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setStopLossData(prev => ({ ...prev, [name]: value }));
  };

  return (
    <div className={`${compact ? 'p-4 border-b border-gray-200 last:border-b-0' : 'card'}`}>
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center space-x-3">
          <div>
            <h3 className="text-lg font-semibold text-gray-900">{position.tradingSymbol}</h3>
            <p className="text-sm text-gray-500">{position.exchange}</p>
          </div>
          <span className={`px-2 py-1 rounded text-xs font-medium ${
            position.positionType === 'BUY' 
              ? 'bg-success-100 text-success-800' 
              : 'bg-danger-100 text-danger-800'
          }`}>
            {position.positionType}
          </span>
          {position.isTrailingActive && (
            <ShieldCheckIcon className="h-5 w-5 text-primary-600" title="Trailing Stop Loss Active" />
          )}
        </div>

        {!compact && (
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setShowStopLossForm(true)}
              className="p-1 text-gray-400 hover:text-gray-600"
              title="Manage Stop Loss"
            >
              <CogIcon className="h-5 w-5" />
            </button>
            <button
              onClick={() => onClose(position.id)}
              className="p-1 text-gray-400 hover:text-danger-600"
              title="Close Position"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <div>
          <p className="text-sm text-gray-500">Quantity</p>
          <p className="font-semibold">{position.quantity}</p>
        </div>
        <div>
          <p className="text-sm text-gray-500">Avg Price</p>
          <p className="font-semibold">₹{position.averagePrice.toFixed(2)}</p>
        </div>
        <div>
          <p className="text-sm text-gray-500">Current Price</p>
          <p className="font-semibold">₹{position.currentPrice.toFixed(2)}</p>
        </div>
        <div>
          <p className="text-sm text-gray-500">Investment</p>
          <p className="font-semibold">₹{investmentValue.toFixed(2)}</p>
        </div>
      </div>

      {/* P&L Section */}
      <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
        <div className="flex items-center space-x-3">
          <div className={`p-2 rounded-full ${isProfitable ? 'bg-success-100' : 'bg-danger-100'}`}>
            {isProfitable ? (
              <ArrowTrendingUpIcon className={`h-5 w-5 text-success-600`} />
            ) : (
              <ArrowTrendingDownIcon className={`h-5 w-5 text-danger-600`} />
            )}
          </div>
          <div>
            <p className="text-sm text-gray-500">Unrealized P&L</p>
            <p className={`text-lg font-bold ${isProfitable ? 'text-success-600' : 'text-danger-600'}`}>
              ₹{position.pnl.toFixed(2)} ({position.pnlPercentage.toFixed(2)}%)
            </p>
          </div>
        </div>
      </div>

      {/* Stop Loss Info */}
      {!compact && (position.stopLossPrice || position.isTrailingActive) && (
        <div className="mt-4 p-3 bg-primary-50 rounded-lg">
          <h4 className="text-sm font-medium text-primary-800 mb-2">Stop Loss Settings</h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-sm">
            {position.stopLossPrice && (
              <div>
                <span className="text-primary-600">SL Price:</span>
                <span className="ml-1 font-medium">₹{position.stopLossPrice.toFixed(2)}</span>
              </div>
            )}
            {position.trailingStopLossPercentage && (
              <div>
                <span className="text-primary-600">TSL %:</span>
                <span className="ml-1 font-medium">{position.trailingStopLossPercentage}%</span>
              </div>
            )}
            {position.trailingStopLossPrice && (
              <div>
                <span className="text-primary-600">TSL Price:</span>
                <span className="ml-1 font-medium">₹{position.trailingStopLossPrice.toFixed(2)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="mt-3 text-xs text-gray-500">
        Last updated: {new Date(position.lastPriceUpdate).toLocaleString()}
      </div>

      {/* Stop Loss Form Modal */}
      {showStopLossForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-md w-full p-6">
            <h3 className="text-lg font-semibold mb-4">Manage Stop Loss - {position.tradingSymbol}</h3>
            
            <form onSubmit={handleStopLossSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Stop Loss Price
                </label>
                <input
                  type="number"
                  name="stopLossPrice"
                  step="0.01"
                  className="input-field mt-1"
                  value={stopLossData.stopLossPrice}
                  onChange={handleInputChange}
                  placeholder="e.g., 150.00"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Trailing Stop Loss Percentage
                </label>
                <input
                  type="number"
                  name="trailingStopLossPercentage"
                  step="0.1"
                  min="0"
                  max="100"
                  className="input-field mt-1"
                  value={stopLossData.trailingStopLossPercentage}
                  onChange={handleInputChange}
                  placeholder="e.g., 2.5"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Trailing Stop Loss Amount
                </label>
                <input
                  type="number"
                  name="trailingStopLossAmount"
                  step="0.01"
                  min="0"
                  className="input-field mt-1"
                  value={stopLossData.trailingStopLossAmount}
                  onChange={handleInputChange}
                  placeholder="e.g., 5.00"
                />
              </div>
              
              <div className="flex space-x-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowStopLossForm(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary flex-1"
                >
                  Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PositionCard;
