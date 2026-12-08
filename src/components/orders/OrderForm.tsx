import React, { useState } from 'react';
import type { OrderRequest } from '../../types';
import { tradingApi } from '../../services/api';

interface OrderFormProps {
  onSubmit: () => void;
  loading?: boolean;
}

const OrderForm: React.FC<OrderFormProps> = ({ onSubmit, loading: externalLoading = false }) => {
  const [formData, setFormData] = useState<Partial<OrderRequest>>({
    tradingSymbol: '',
    exchange: 'NSE',
    transactionType: 'BUY',
    orderType: 'MARKET',
    quantity: 1,
    product: 'MIS',
    validity: 'DAY',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.tradingSymbol || !formData.quantity) {
      setError('Please fill in all required fields');
      return;
    }

    const orderData: OrderRequest = {
      instrumentToken: '256265', // Mock token for demo
      tradingSymbol: formData.tradingSymbol,
      exchange: formData.exchange!,
      transactionType: formData.transactionType!,
      orderType: formData.orderType!,
      quantity: formData.quantity,
      price: formData.price,
      triggerPrice: formData.triggerPrice,
      product: formData.product!,
      validity: formData.validity!,
      stopLossPrice: formData.stopLossPrice,
      trailingStopLossPercentage: formData.trailingStopLossPercentage,
      trailingStopLossAmount: formData.trailingStopLossAmount,
    };

    try {
      setLoading(true);
      setError('');
      
      const response = await tradingApi.placeOrder(orderData);
      
      if (response.success) {
        onSubmit();
        // Reset form
        setFormData({
          tradingSymbol: '',
          exchange: 'NSE',
          transactionType: 'BUY',
          orderType: 'MARKET',
          quantity: 1,
          product: 'MIS',
          validity: 'DAY',
        });
      } else {
        setError(response.message || 'Failed to place order');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to place order');
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'number' ? (value ? parseFloat(value) : undefined) : value
    }));
  };

  const isLoading = loading || externalLoading;
  const requiresPrice = formData.orderType === 'LIMIT' || formData.orderType === 'SL';
  const requiresTriggerPrice = formData.orderType === 'SL' || formData.orderType === 'SLM';

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-md bg-danger-50 p-4">
          <div className="text-sm text-danger-700">{error}</div>
        </div>
      )}

      {/* Trading Symbol */}
      <div>
        <label className="block text-sm font-medium text-gray-700">
          Trading Symbol *
        </label>
        <input
          type="text"
          name="tradingSymbol"
          required
          className="input-field mt-1"
          placeholder="e.g., RELIANCE, TCS, NIFTY"
          value={formData.tradingSymbol || ''}
          onChange={handleInputChange}
        />
      </div>

      {/* Transaction Type and Order Type */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700">
            Transaction Type
          </label>
          <select
            name="transactionType"
            className="input-field mt-1"
            value={formData.transactionType}
            onChange={handleInputChange}
          >
            <option value="BUY">Buy</option>
            <option value="SELL">Sell</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">
            Order Type
          </label>
          <select
            name="orderType"
            className="input-field mt-1"
            value={formData.orderType}
            onChange={handleInputChange}
          >
            <option value="MARKET">Market</option>
            <option value="LIMIT">Limit</option>
            <option value="SL">Stop Loss</option>
            <option value="SLM">Stop Loss Market</option>
          </select>
        </div>
      </div>

      {/* Quantity and Price */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700">
            Quantity *
          </label>
          <input
            type="number"
            name="quantity"
            required
            min="1"
            className="input-field mt-1"
            value={formData.quantity || ''}
            onChange={handleInputChange}
          />
        </div>
        {requiresPrice && (
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Price *
            </label>
            <input
              type="number"
              name="price"
              required={requiresPrice}
              step="0.01"
              className="input-field mt-1"
              value={formData.price || ''}
              onChange={handleInputChange}
            />
          </div>
        )}
      </div>

      {/* Trigger Price */}
      {requiresTriggerPrice && (
        <div>
          <label className="block text-sm font-medium text-gray-700">
            Trigger Price *
          </label>
          <input
            type="number"
            name="triggerPrice"
            required={requiresTriggerPrice}
            step="0.01"
            className="input-field mt-1"
            value={formData.triggerPrice || ''}
            onChange={handleInputChange}
          />
        </div>
      )}

      {/* Product and Validity */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700">
            Product
          </label>
          <select
            name="product"
            className="input-field mt-1"
            value={formData.product}
            onChange={handleInputChange}
          >
            <option value="MIS">MIS (Intraday)</option>
            <option value="CNC">CNC (Delivery)</option>
            <option value="NRML">NRML (Normal)</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">
            Validity
          </label>
          <select
            name="validity"
            className="input-field mt-1"
            value={formData.validity}
            onChange={handleInputChange}
          >
            <option value="DAY">Day</option>
            <option value="IOC">IOC</option>
          </select>
        </div>
      </div>

      {/* Stop Loss Settings */}
      <div className="border-t border-gray-200 pt-4">
        <h4 className="text-sm font-medium text-gray-700 mb-3">Stop Loss Settings (Optional)</h4>
        
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Stop Loss Price
            </label>
            <input
              type="number"
              name="stopLossPrice"
              step="0.01"
              className="input-field mt-1"
              value={formData.stopLossPrice || ''}
              onChange={handleInputChange}
            />
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">
                Trailing SL %
              </label>
              <input
                type="number"
                name="trailingStopLossPercentage"
                step="0.1"
                min="0"
                max="100"
                className="input-field mt-1"
                value={formData.trailingStopLossPercentage || ''}
                onChange={handleInputChange}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">
                Trailing SL Amount
              </label>
              <input
                type="number"
                name="trailingStopLossAmount"
                step="0.01"
                min="0"
                className="input-field mt-1"
                value={formData.trailingStopLossAmount || ''}
                onChange={handleInputChange}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Submit Button */}
      <div className="flex space-x-3">
        <button
          type="submit"
          disabled={isLoading}
          className="btn-primary flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? 'Placing Order...' : 'Place Order'}
        </button>
      </div>
    </form>
  );
};

export default OrderForm;
