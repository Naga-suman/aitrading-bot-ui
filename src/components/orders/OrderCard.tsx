import React from 'react';
import type { TradeOrder } from '../../types';
import { XCircleIcon, CheckCircleIcon, ClockIcon } from '@heroicons/react/24/outline';

interface OrderCardProps {
  order: TradeOrder;
  onCancel: (orderId: number) => void;
  compact?: boolean;
}

const OrderCard: React.FC<OrderCardProps> = ({ order, onCancel, compact = false }) => {
  const getStatusColor = (status: TradeOrder['status']) => {
    switch (status) {
      case 'COMPLETE':
        return 'text-success-600 bg-success-50';
      case 'CANCELLED':
      case 'REJECTED':
        return 'text-danger-600 bg-danger-50';
      case 'OPEN':
        return 'text-warning-600 bg-warning-50';
      default:
        return 'text-gray-600 bg-gray-50';
    }
  };

  const getStatusIcon = (status: TradeOrder['status']) => {
    switch (status) {
      case 'COMPLETE':
        return <CheckCircleIcon className="h-4 w-4" />;
      case 'CANCELLED':
      case 'REJECTED':
        return <XCircleIcon className="h-4 w-4" />;
      case 'OPEN':
        return <ClockIcon className="h-4 w-4" />;
      default:
        return null;
    }
  };

  const canCancel = order.status === 'OPEN';

  return (
    <div className={`${compact ? 'p-4 border-b border-gray-200 last:border-b-0' : 'card'}`}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center space-x-3 mb-2">
            <h3 className="font-semibold text-gray-900">{order.tradingSymbol}</h3>
            <span className={`inline-flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(order.status)}`}>
              {getStatusIcon(order.status)}
              <span>{order.status}</span>
            </span>
            <span className={`px-2 py-1 rounded text-xs font-medium ${
              order.transactionType === 'BUY' 
                ? 'bg-success-100 text-success-800' 
                : 'bg-danger-100 text-danger-800'
            }`}>
              {order.transactionType}
            </span>
          </div>
          
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <span className="text-gray-500">Quantity</span>
              <div className="font-medium">{order.quantity}</div>
            </div>
            <div>
              <span className="text-gray-500">Type</span>
              <div className="font-medium">{order.orderType}</div>
            </div>
            {order.price && (
              <div>
                <span className="text-gray-500">Price</span>
                <div className="font-medium">₹{order.price.toFixed(2)}</div>
              </div>
            )}
            {order.averagePrice && (
              <div>
                <span className="text-gray-500">Avg Price</span>
                <div className="font-medium">₹{order.averagePrice.toFixed(2)}</div>
              </div>
            )}
          </div>

          {!compact && (
            <div className="mt-3 grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
              <div>
                <span className="text-gray-500">Filled</span>
                <div className="font-medium">{order.filledQuantity}/{order.quantity}</div>
              </div>
              <div>
                <span className="text-gray-500">Product</span>
                <div className="font-medium">{order.product}</div>
              </div>
              <div>
                <span className="text-gray-500">Validity</span>
                <div className="font-medium">{order.validity}</div>
              </div>
            </div>
          )}

          <div className="mt-2 text-xs text-gray-500">
            Order placed: {new Date(order.orderTimestamp).toLocaleString()}
          </div>
        </div>

        {canCancel && !compact && (
          <button
            onClick={() => onCancel(order.id)}
            className="ml-4 btn-danger text-sm"
          >
            Cancel
          </button>
        )}
      </div>

      {order.statusMessage && (
        <div className="mt-3 p-3 bg-gray-50 rounded-md">
          <p className="text-sm text-gray-600">{order.statusMessage}</p>
        </div>
      )}
    </div>
  );
};

export default OrderCard;
