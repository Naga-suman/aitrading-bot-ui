import React, { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { usePositions, useOrders } from '../../hooks/useTradingData';
import OrderForm from '../orders/OrderForm';
import PositionCard from '../positions/PositionCard';
import OrderCard from '../orders/OrderCard';
import MarketOverview from './MarketOverview';
import { PlusIcon, ChartBarIcon, DocumentTextIcon } from '@heroicons/react/24/outline';

const Dashboard: React.FC = () => {
  const { user, kiteConnected, connectKite } = useAuth();
  const { positions, loading: positionsLoading } = usePositions();
  const { orders, loading: ordersLoading } = useOrders();
  const [showOrderForm, setShowOrderForm] = useState(false);

  const activePositions = positions.filter(p => p.isActive);
  const recentOrders = orders.slice(0, 3);

  const totalPnL = activePositions.reduce((sum, position) => sum + position.pnl, 0);
  const totalInvestment = activePositions.reduce((sum, position) => 
    sum + (position.averagePrice * position.quantity), 0
  );

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Welcome back, {user?.username}!
          </h1>
          <p className="text-gray-600">
            Monitor your trades and manage your portfolio
          </p>
        </div>
        
        <div className="mt-4 md:mt-0 flex items-center space-x-4">
          {!kiteConnected && (
            <div className="bg-warning-50 border border-warning-200 rounded-lg p-3 flex items-center space-x-2">
              <div className="w-2 h-2 bg-warning-500 rounded-full" />
              <span className="text-sm text-warning-800">
                Kite not connected
              </span>
              <button
                onClick={connectKite}
                className="text-sm text-primary-600 hover:text-primary-700 font-medium"
              >
                Connect Now
              </button>
            </div>
          )}
          
          <button
            onClick={() => setShowOrderForm(true)}
            className="btn-primary flex items-center space-x-2"
          >
            <PlusIcon className="h-4 w-4" />
            <span>New Order</span>
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="card">
          <div className="flex items-center">
            <div className="flex-1">
              <p className="text-sm font-medium text-gray-600">Total P&L</p>
              <p className={`text-2xl font-bold ${totalPnL >= 0 ? 'text-success-600' : 'text-danger-600'}`}>
                ₹{totalPnL.toFixed(2)}
              </p>
            </div>
            <ChartBarIcon className="h-8 w-8 text-gray-400" />
          </div>
        </div>

        <div className="card">
          <div className="flex items-center">
            <div className="flex-1">
              <p className="text-sm font-medium text-gray-600">Investment</p>
              <p className="text-2xl font-bold text-gray-900">₹{totalInvestment.toFixed(2)}</p>
            </div>
            <DocumentTextIcon className="h-8 w-8 text-gray-400" />
          </div>
        </div>

        <div className="card">
          <div className="flex items-center">
            <div className="flex-1">
              <p className="text-sm font-medium text-gray-600">Active Positions</p>
              <p className="text-2xl font-bold text-gray-900">{activePositions.length}</p>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-center">
            <div className="flex-1">
              <p className="text-sm font-medium text-gray-600">Today's Orders</p>
              <p className="text-2xl font-bold text-gray-900">{orders.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Market Overview */}
      <MarketOverview />

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Positions */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-900">Recent Positions</h3>
            <a href="/positions" className="text-sm text-primary-600 hover:text-primary-700">
              View All
            </a>
          </div>
          
          <div className="space-y-4">
            {positionsLoading ? (
              <div className="flex justify-center py-4">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary-600"></div>
              </div>
            ) : activePositions.length > 0 ? (
              activePositions.slice(0, 3).map((position) => (
                <PositionCard
                  key={position.id}
                  position={position}
                  onClose={() => {}}
                  onUpdateStopLoss={() => {}}
                  compact
                />
              ))
            ) : (
              <div className="text-center py-4 text-gray-500">
                No active positions
              </div>
            )}
          </div>
        </div>

        {/* Recent Orders */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-900">Recent Orders</h3>
            <a href="/orders" className="text-sm text-primary-600 hover:text-primary-700">
              View All
            </a>
          </div>
          
          <div className="space-y-4">
            {ordersLoading ? (
              <div className="flex justify-center py-4">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary-600"></div>
              </div>
            ) : recentOrders.length > 0 ? (
              recentOrders.map((order) => (
                <OrderCard key={order.id} order={order} onCancel={() => {}} compact />
              ))
            ) : (
              <div className="text-center py-4 text-gray-500">
                No recent orders
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Order Form Modal */}
      {showOrderForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">Place New Order</h3>
                <button
                  onClick={() => setShowOrderForm(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  ×
                </button>
              </div>
              <OrderForm onSubmit={() => setShowOrderForm(false)} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
