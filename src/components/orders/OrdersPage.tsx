import React from 'react';
import { useOrders } from '../../hooks/useTradingData';
import OrderCard from './OrderCard';

const OrdersPage: React.FC = () => {
  const { orders, loading, error, cancelOrder } = useOrders();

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
        <div className="text-danger-600 mb-4">Error loading orders: {error}</div>
        <button onClick={() => window.location.reload()} className="btn-primary">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
          <p className="text-gray-600">View and manage your trading orders</p>
        </div>
      </div>

      <div className="grid gap-4">
        {orders.length > 0 ? (
          orders.map((order) => (
            <OrderCard 
              key={order.id} 
              order={order} 
              onCancel={cancelOrder}
            />
          ))
        ) : (
          <div className="card text-center py-12">
            <div className="text-gray-500 mb-4">No orders found</div>
            <p className="text-sm text-gray-400">
              Your trading orders will appear here once you start trading.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default OrdersPage;
