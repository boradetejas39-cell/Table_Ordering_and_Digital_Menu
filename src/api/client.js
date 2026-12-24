export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(
  /\/+$/,
  ''
);

function apiUrl(path) {
  return `${API_BASE_URL}${path}`;
}

export async function fetchState() {
  const res = await fetch(apiUrl('/api/state'), { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to load restaurant data');
  return res.json();
}

export async function placeOrder(payload) {
  const res = await fetch(apiUrl('/api/orders'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to place order');
  }
  return res.json();
}

export async function updateOrderStatus(orderId, updates) {
  const res = await fetch(apiUrl(`/api/orders/${orderId}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update order');
  return res.json();
}

export async function createServiceRequest(payload) {
  const res = await fetch(apiUrl('/api/service-requests'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to send request');
  return res.json();
}

export async function resolveServiceRequest(requestId, extra = {}) {
  const res = await fetch(apiUrl(`/api/service-requests/${requestId}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'resolved', ...extra }),
  });
  if (!res.ok) throw new Error('Failed to resolve request');
  return res.json();
}

export async function createMenuItem(payload) {
  const res = await fetch(apiUrl('/api/menu'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create menu item');
  return res.json();
}

export async function updateMenuItem(itemId, updates) {
  const res = await fetch(apiUrl(`/api/menu/${itemId}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update menu item');
  return res.json();
}

export async function deleteMenuItem(itemId) {
  const res = await fetch(apiUrl(`/api/menu/${itemId}`), {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete menu item');
  return res.json();
}

export async function updateRestaurantProfile(updates) {
  const res = await fetch(apiUrl('/api/restaurant'), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update restaurant details');
  return res.json();
}

export async function addTable(payload) {
  const res = await fetch(apiUrl('/api/tables'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create table');
  }
  return res.json();
}

export async function deleteTable(tableId) {
  const res = await fetch(apiUrl(`/api/tables/${tableId}`), {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete table');
  return res.json();
}

export async function notifyTableQrScan(payload) {
  const res = await fetch(apiUrl('/api/table-scan'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  return res.json();
}

export async function releaseTableSession(tableNumber) {
  const res = await fetch(apiUrl('/api/table-release'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tableNumber }),
  });
  if (!res.ok) throw new Error('Failed to release table');
  return res.json();
}
