import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE_URL, fetchState } from './api/client.js';
import { initialState } from './data/initialData.js';
import CustomerView from './components/CustomerView.jsx';
import KitchenView from './components/KitchenView.jsx';
import AdminView from './components/AdminView.jsx';

function parseRouteFromLocation() {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);

  // Dedicated link path: /kitchen
  if (pathname === '/kitchen' || params.get('view') === 'kitchen') {
    return { route: 'kitchen', tableNumber: '1', qrCode: '' };
  }

  // Dedicated link path: /admin
  if (pathname === '/admin' || params.get('view') === 'admin') {
    return { route: 'admin', tableNumber: '1', qrCode: '' };
  }

  // Dedicated per-table QR path: /table/4 or /?table=4&qr=TBL-04 (or main landing page /)
  const tablePathMatch = pathname.match(/^\/table\/([^/]+)$/i);
  const isQrScan = Boolean(
    tablePathMatch || params.get('table') || params.get('qr')
  );
  const resolvedTable = tablePathMatch
    ? decodeURIComponent(tablePathMatch[1])
    : params.get('table') || '1';

  const resolvedQr =
    params.get('qr') || `TBL-${String(resolvedTable).padStart(2, '0')}`;

  return {
    route: 'customer',
    tableNumber: String(resolvedTable),
    qrCode: resolvedQr,
    isQrScan,
  };
}

export default function App() {
  const [appState, setAppState] = useState(initialState);
  const [routeState, setRouteState] = useState(() => parseRouteFromLocation());
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3600);
  }, []);

  // Listen to browser back/forward navigation across /, /kitchen, /admin, /table/:id
  useEffect(() => {
    const onPopState = () => {
      setRouteState(parseRouteFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (
      appState.schemaVersion !== initialState.schemaVersion ||
      appState.restaurant?.currency !== '₹'
    ) {
      setAppState(initialState);
    }
  }, [appState.schemaVersion, appState.restaurant?.currency]);

  useEffect(() => {
    fetchState()
      .then((data) => setAppState(data))
      .catch(() => {});

    const es = new EventSource(`${API_BASE_URL}/api/events`);
    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.state) {
          setAppState(payload.state);
        }
      } catch {
        // ignore keepalive
      }
    };

    // Fallback sync poll in case Render free-tier wakes from sleep
    const fallbackTimer = setInterval(() => {
      if (es.readyState !== EventSource.OPEN) {
        fetchState()
          .then((data) => setAppState(data))
          .catch(() => {});
      }
    }, 8000);

    return () => {
      clearInterval(fallbackTimer);
      es.close();
    };
  }, [initialState.schemaVersion]);

  return (
    <div>
      {toast && <div className="toast-notification">{toast}</div>}

      {/* MAIN LANDING PAGE (/) & TABLE QR LINKS (/table/1, /?table=1) -> PURE CUSTOMER ORDERING INTERFACE */}
      {routeState.route === 'customer' && (
        <CustomerView
          state={appState}
          tableNumber={routeState.tableNumber}
          scannedQrCode={routeState.qrCode}
          isQrScan={routeState.isQrScan}
          showToast={showToast}
        />
      )}

      {/* SEPARATE LINK PATH: /kitchen -> STANDALONE KITCHEN PANEL (NO REVENUE) */}
      {routeState.route === 'kitchen' && (
        <KitchenView state={appState} showToast={showToast} />
      )}

      {/* SEPARATE LINK PATH: /admin -> STANDALONE ADMIN PANEL */}
      {routeState.route === 'admin' && (
        <AdminView state={appState} showToast={showToast} />
      )}
    </div>
  );
}
