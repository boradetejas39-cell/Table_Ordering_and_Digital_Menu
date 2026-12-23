import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Inbox,
  IndianRupee,
  PackageCheck,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Save,
  Settings,
  Trash2,
  UserCheck,
  Utensils,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import {
  addTable,
  createMenuItem,
  deleteMenuItem,
  deleteTable,
  resolveServiceRequest,
  updateMenuItem,
  updateOrderStatus,
  updateRestaurantProfile,
} from '../api/client.js';
import { formatINR } from '../utils/currency.js';

function formatElapsed(isoDate) {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000)
  );
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m ago`;
}

function TableQrCard({
  table,
  restaurantName,
  baseUrl,
  onDeleteTable,
  showToast,
}) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const tableCode = table.code || `TBL-${String(table.number).padStart(2, '0')}`;
  const targetUrl = `${baseUrl.replace(/\/$/, '')}/table/${encodeURIComponent(
    table.number
  )}?qr=${encodeURIComponent(tableCode)}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(targetUrl, {
      width: 360,
      margin: 1,
      color: {
        dark: '#160f0a',
        light: '#fff8ef',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, [targetUrl]);

  const handleDownloadTentCard = () => {
    if (!qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 820;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#120d0b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#d8a467';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

    ctx.fillStyle = '#f0cfa0';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      (restaurantName || 'RESTAURANT').toUpperCase(),
      canvas.width / 2,
      105
    );

    ctx.fillStyle = '#b9aa9b';
    ctx.font = '600 18px sans-serif';
    ctx.fillText('SCAN TO VIEW MENU & ORDER DIRECTLY', canvas.width / 2, 148);

    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#fff8ef';
      ctx.fillRect(120, 185, 360, 360);
      ctx.drawImage(img, 135, 200, 330, 330);

      ctx.fillStyle = '#f8f3ec';
      ctx.font = 'bold 44px Georgia, serif';
      ctx.fillText(
        `TABLE ${String(table.number).padStart(2, '0')}`,
        canvas.width / 2,
        625
      );

      ctx.fillStyle = '#d8a467';
      ctx.font = '600 20px sans-serif';
      ctx.fillText(`${table.label}  ·  ID: ${tableCode}`, canvas.width / 2, 668);

      ctx.fillStyle = '#847568';
      ctx.font = '16px sans-serif';
      ctx.fillText(
        'Browse Menu in ₹  •  Order Multiple Rounds  •  Pay via UPI / Card',
        canvas.width / 2,
        735
      );

      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `${tableCode}-table-${table.number}-qr-card.png`;
      link.click();
    };
    img.src = qrDataUrl;
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      showToast(`Copied Table ${table.number} ordering link`);
    } catch {
      showToast(targetUrl);
    }
  };

  return (
    <div className="qr-card">
      <div
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span className="popular-tag">{tableCode}</span>
        <button
          type="button"
          onClick={() => onDeleteTable(table)}
          title="Remove table"
          style={{ color: 'var(--text-dim)', padding: 4 }}
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div
        style={{
          fontWeight: 700,
          color: 'var(--gold-light)',
          fontSize: '1.08rem',
        }}
      >
        {table.label}
      </div>
      <div
        style={{
          fontSize: '0.76rem',
          color: 'var(--text-muted)',
          marginTop: -6,
        }}
      >
        Capacity: {table.seats} Guests
      </div>

      {qrDataUrl && (
        <div className="qr-frame">
          <img
            src={qrDataUrl}
            alt={`QR code for ${table.label}`}
            style={{ width: 168, height: 168, display: 'block' }}
          />
        </div>
      )}

      <code
        style={{
          fontSize: '0.68rem',
          color: 'var(--text-dim)',
          wordBreak: 'break-all',
          background: 'rgba(0,0,0,0.28)',
          padding: '6px 8px',
          borderRadius: 6,
          width: '100%',
        }}
      >
        {targetUrl}
      </code>

      <div style={{ display: 'flex', gap: 6, width: '100%', marginTop: 4 }}>
        <button
          type="button"
          className="btn-add-dish"
          style={{ flex: 1.3, justifyContent: 'center', padding: '8px 10px' }}
          onClick={handleDownloadTentCard}
        >
          <Download size={14} /> Tent PNG
        </button>
        <button
          type="button"
          className="btn-glass"
          style={{ padding: '8px 10px', fontSize: '0.78rem' }}
          onClick={handleCopyUrl}
          title="Copy link"
        >
          <Copy size={13} />
        </button>
        <a
          href={`/table/${encodeURIComponent(table.number)}?qr=${encodeURIComponent(
            tableCode
          )}`}
          target="_blank"
          rel="noreferrer"
          className="btn-glass"
          style={{
            flex: 1,
            padding: '8px 10px',
            fontSize: '0.78rem',
            textDecoration: 'none',
          }}
        >
          <ExternalLink size={13} /> Open
        </a>
      </div>
    </div>
  );
}

export default function AdminView({ state, showToast }) {
  const {
    restaurant,
    categories,
    menuItems,
    tables,
    orders,
    serviceRequests,
    waiters = ['Aarav Sharma', 'Rohan Verma', 'Priya Nair', 'Vikram Singh', 'Ananya Joshi'],
  } = state;
  const currency = restaurant.currency || '₹';

  const handleAssignWaiter = async (order, round, newWaiter) => {
    try {
      await updateOrderStatus(order.id, {
        roundId: round?.id,
        waiterName: newWaiter,
      });
      showToast(`Assigned waiter ${newWaiter} to Order #${order.orderNumber}`);
    } catch {
      showToast('Failed to update waiter');
    }
  };

  const [section, setSection] = useState('revenue');
  const [baseUrl, setBaseUrl] = useState(() => window.location.origin);

  // New table form
  const [newTableNum, setNewTableNum] = useState('');
  const [newTableLabel, setNewTableLabel] = useState('');
  const [newTableSeats, setNewTableSeats] = useState(4);

  // New dish form
  const [dishForm, setDishForm] = useState({
    name: '',
    categoryId: categories[0]?.id || 'starters',
    price: '',
    dietary: 'Veg',
    prepTime: '15 min',
    description: '',
    image: '',
    popular: false,
  });

  // Restaurant profile form
  const [profileForm, setProfileForm] = useState({
    name: restaurant.name || '',
    subtitle: restaurant.subtitle || '',
    tagline: restaurant.tagline || '',
    currency: restaurant.currency || '₹',
    upiId: restaurant.upiId || 'aureliadining@upi',
    serviceHours: restaurant.serviceHours || '',
    heroImage: restaurant.heroImage || '/images/hero-bg.jpg',
    waitersText: (waiters || []).join(', '),
  });

  useEffect(() => {
    setProfileForm({
      name: restaurant.name || '',
      subtitle: restaurant.subtitle || '',
      tagline: restaurant.tagline || '',
      currency: restaurant.currency || '₹',
      upiId: restaurant.upiId || 'aureliadining@upi',
      serviceHours: restaurant.serviceHours || '',
      heroImage: restaurant.heroImage || '/images/hero-bg.jpg',
      waitersText: (waiters || []).join(', '),
    });
  }, [restaurant, waiters]);

  // Flatten rounds for granular Pending vs Processing vs Ready sections
  const allRounds = useMemo(() => {
    const entries = [];
    for (const order of orders) {
      if (order.status === 'cancelled') continue;
      const rounds =
        Array.isArray(order.rounds) && order.rounds.length > 0
          ? order.rounds
          : [
              {
                id: `${order.id}-r1`,
                roundNumber: 1,
                kotNumber: `${order.orderNumber}-R1`,
                items: order.items || [],
                notes: order.notes || '',
                status: order.status || 'received',
                createdAt: order.createdAt,
              },
            ];
      for (const rnd of rounds) {
        entries.push({ order, round: rnd });
      }
    }
    return entries;
  }, [orders]);

  const pendingRounds = useMemo(
    () =>
      allRounds.filter(
        ({ order, round }) =>
          order.status !== 'completed' && round.status === 'received'
      ),
    [allRounds]
  );

  const processingRounds = useMemo(
    () =>
      allRounds.filter(
        ({ order, round }) =>
          order.status !== 'completed' && round.status === 'preparing'
      ),
    [allRounds]
  );

  const readyRounds = useMemo(
    () =>
      allRounds.filter(
        ({ order, round }) =>
          order.status !== 'completed' && round.status === 'ready'
      ),
    [allRounds]
  );

  const unpaidActiveOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.paymentStatus !== 'paid' &&
          o.status !== 'completed' &&
          o.status !== 'cancelled'
      ),
    [orders]
  );

  const completedOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.paymentStatus === 'paid' || o.status === 'completed'
      ),
    [orders]
  );

  const pendingAlerts = useMemo(
    () => serviceRequests.filter((r) => r.status === 'pending'),
    [serviceRequests]
  );

  // REVENUE SYSTEM ANALYTICS
  const revenueAnalytics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const paidOrders = validOrders.filter((o) => o.paymentStatus === 'paid');
    const unpaidOrders = validOrders.filter((o) => o.paymentStatus !== 'paid');

    const collectedRevenue = paidOrders.reduce(
      (s, o) => s + Number(o.total || 0),
      0
    );
    const pendingRevenue = unpaidOrders.reduce(
      (s, o) => s + Number(o.total || 0),
      0
    );
    const grossVolume = collectedRevenue + pendingRevenue;
    const totalGst = validOrders.reduce((s, o) => s + Number(o.tax || 0), 0);
    const avgOrderValue =
      validOrders.length > 0 ? Math.round(grossVolume / validOrders.length) : 0;

    // Payment method split
    const byPayment = { upi: 0, card: 0, cash: 0 };
    for (const o of paidOrders) {
      if (o.paymentMethod === 'upi_instant') byPayment.upi += Number(o.total || 0);
      else if (o.paymentMethod === 'card_online')
        byPayment.card += Number(o.total || 0);
      else byPayment.cash += Number(o.total || 0);
    }

    // Top selling dishes
    const dishMap = {};
    for (const o of validOrders) {
      for (const it of o.items || []) {
        const key = it.name;
        const unit =
          Number(it.price || 0) +
          (it.selectedAddons || []).reduce((a, ad) => a + Number(ad.price || 0), 0);
        if (!dishMap[key]) dishMap[key] = { name: key, qty: 0, revenue: 0 };
        dishMap[key].qty += Number(it.quantity || 1);
        dishMap[key].revenue += unit * Number(it.quantity || 1);
      }
    }
    const topDishes = Object.values(dishMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    // Table-wise revenue
    const tableMap = {};
    for (const o of validOrders) {
      const tKey = `Table ${String(o.tableNumber).padStart(2, '0')}`;
      if (!tableMap[tKey]) tableMap[tKey] = { table: tKey, orders: 0, revenue: 0 };
      tableMap[tKey].orders += 1;
      tableMap[tKey].revenue += Number(o.total || 0);
    }
    const tableBreakdown = Object.values(tableMap).sort(
      (a, b) => b.revenue - a.revenue
    );

    return {
      collectedRevenue,
      pendingRevenue,
      grossVolume,
      totalGst,
      avgOrderValue,
      paidCount: paidOrders.length,
      unpaidCount: unpaidOrders.length,
      byPayment,
      topDishes,
      tableBreakdown,
    };
  }, [orders]);

  const handleRoundAdvance = async (order, round, nextStatus, label) => {
    try {
      await updateOrderStatus(order.id, {
        roundId: round.id,
        roundStatus: nextStatus,
      });
      showToast(
        `Order #${order.orderNumber} (Table ${order.tableNumber}) → ${label}`
      );
    } catch {
      showToast('Failed to update order');
    }
  };

  const handleCancelOrder = async (order) => {
    try {
      await updateOrderStatus(order.id, { status: 'cancelled' });
      showToast(`Cancelled Order #${order.orderNumber}`);
    } catch {
      showToast('Failed to cancel order');
    }
  };

  const handleSettleOrder = async (order, method = 'cash_or_pos') => {
    try {
      await updateOrderStatus(order.id, {
        paymentStatus: 'paid',
        paymentMethod: method,
      });
      showToast(
        `Order #${order.orderNumber} (${formatINR(
          order.total,
          currency
        )}) marked Paid & Closed`
      );
    } catch {
      showToast('Failed to mark order paid');
    }
  };

  const handleCreateTable = async (e) => {
    e.preventDefault();
    if (!newTableNum.trim()) return;
    try {
      const created = await addTable({
        number: newTableNum.trim(),
        label:
          newTableLabel.trim() ||
          `Table ${newTableNum.trim().padStart(2, '0')} · Dining Area`,
        seats: Number(newTableSeats || 4),
      });
      setNewTableNum('');
      setNewTableLabel('');
      showToast(`Created QR (${created.code}) for Table ${created.number}`);
    } catch (err) {
      showToast(err.message || 'Could not add table');
    }
  };

  const handleDeleteTable = async (tbl) => {
    try {
      await deleteTable(tbl.id);
      showToast(`Removed ${tbl.label}`);
    } catch {
      showToast('Could not remove table');
    }
  };

  const handleCreateDish = async (e) => {
    e.preventDefault();
    if (!dishForm.name.trim() || !dishForm.price) return;
    try {
      await createMenuItem({
        ...dishForm,
        price: Number(dishForm.price),
      });
      setDishForm({
        ...dishForm,
        name: '',
        price: '',
        description: '',
        image: '',
        popular: false,
      });
      showToast('Published new dish in ₹ to customer menu');
    } catch {
      showToast('Failed to add dish');
    }
  };

  const handleToggleStock = async (dish) => {
    try {
      await updateMenuItem(dish.id, { inStock: !dish.inStock });
      showToast(
        `${dish.name} marked ${!dish.inStock ? 'In Stock' : 'Sold Out'}`
      );
    } catch {
      showToast('Failed to toggle stock');
    }
  };

  const handleDeleteDish = async (dish) => {
    try {
      await deleteMenuItem(dish.id);
      showToast(`Removed ${dish.name}`);
    } catch {
      showToast('Failed to delete dish');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      const parsedWaiters = (profileForm.waitersText || '')
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean);
      const { waitersText, ...restProfile } = profileForm;
      await updateRestaurantProfile({
        ...restProfile,
        ...(parsedWaiters.length > 0 ? { waiters: parsedWaiters } : {}),
      });
      showToast('Saved restaurant branding, waiters list & UPI settings');
    } catch {
      showToast('Failed to save settings');
    }
  };

  const renderAdminRounds = (list, emptyText) => {
    if (list.length === 0) {
      return (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '50px 24px',
            textAlign: 'center',
            color: 'var(--text-muted)',
          }}
        >
          {emptyText}
        </div>
      );
    }

    return (
      <div className="kds-grid">
        {list.map(({ order, round }) => (
          <div key={round.id} className={`kds-ticket status-${round.status}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span className="popular-tag">
                Table {order.tableNumber} · {order.tableCode}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.76rem',
                  color: 'var(--text-muted)',
                }}
              >
                <Clock size={13} /> {formatElapsed(round.createdAt)}
              </span>
            </div>

            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                Order #{order.orderNumber} · Batch {round.roundNumber} (KOT #
                {round.kotNumber})
              </h3>
              {order.guestName && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-ivory)', marginTop: 2 }}>
                  Customer: <strong>{order.guestName}</strong>
                </div>
              )}
              <div style={{ fontSize: '0.8rem', color: 'var(--gold-light)', marginTop: 2 }}>
                Order Running Total: {formatINR(order.total, currency)} ·{' '}
                {order.paymentStatus === 'paid' ? 'PAID ✓' : 'UNPAID TAB'}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.8rem',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  color: 'var(--text-muted)',
                }}
              >
                <UserCheck size={14} color="var(--gold-primary)" /> Waiter:
              </span>
              <select
                className="form-select"
                style={{ padding: '6px 10px', fontSize: '0.8rem', flex: 1 }}
                value={round.waiterName || order.waiterName || waiters[0]}
                onChange={(e) => handleAssignWaiter(order, round, e.target.value)}
              >
                {waiters.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>

            <div
              style={{
                display: 'grid',
                gap: 6,
                padding: '10px 0',
                borderTop: '1px solid rgba(255,255,255,0.06)',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                fontSize: '0.88rem',
              }}
            >
              {round.items.map((it, idx) => (
                <div
                  key={idx}
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <span>
                    <strong>{it.quantity}×</strong> {it.name}
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {formatINR(it.price * it.quantity, currency)}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {round.status === 'received' && (
                <>
                  <button
                    type="button"
                    className="btn-gold"
                    style={{ flex: 1, padding: '10px 12px' }}
                    onClick={() =>
                      handleRoundAdvance(order, round, 'preparing', 'Processing')
                    }
                  >
                    <Flame size={15} /> Start Processing
                  </button>
                  <button
                    type="button"
                    className="btn-glass"
                    style={{ padding: '10px 12px', color: '#f87171' }}
                    onClick={() => handleCancelOrder(order)}
                    title="Cancel Order"
                  >
                    <XCircle size={15} />
                  </button>
                </>
              )}

              {round.status === 'preparing' && (
                <button
                  type="button"
                  className="btn-gold"
                  style={{ width: '100%', padding: '10px 12px' }}
                  onClick={() =>
                    handleRoundAdvance(order, round, 'ready', 'Ready to Serve')
                  }
                >
                  <Utensils size={15} /> Mark Ready to Serve
                </button>
              )}

              {round.status === 'ready' && (
                <button
                  type="button"
                  className="btn-gold"
                  style={{ width: '100%', padding: '10px 12px' }}
                  onClick={() =>
                    handleRoundAdvance(order, round, 'served', 'Served')
                  }
                >
                  <Check size={15} /> Confirm Served at Table
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="panel-shell">
      {/* ADMIN SIDEBAR WITH SEPARATE SECTIONS */}
      <aside className="panel-sidebar">
        <div className="panel-brand">
          <div className="panel-brand-role">Admin Management Panel</div>
          <div className="panel-brand-name">{restaurant.name}</div>
        </div>

        <nav className="panel-nav">
          <div className="panel-nav-group-label">Finance &amp; Analytics</div>
          <button
            type="button"
            className={`panel-nav-btn ${section === 'revenue' ? 'active' : ''}`}
            onClick={() => setSection('revenue')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <IndianRupee size={16} /> Revenue System
            </span>
          </button>

          <div className="panel-nav-group-label">Order Management</div>
          <button
            type="button"
            className={`panel-nav-btn ${section === 'pending' ? 'active' : ''}`}
            onClick={() => setSection('pending')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Inbox size={16} /> Pending Orders
            </span>
            <span
              className={`panel-count-pill ${
                pendingRounds.length > 0 ? 'urgent' : ''
              }`}
            >
              {pendingRounds.length}
            </span>
          </button>

          <button
            type="button"
            className={`panel-nav-btn ${
              section === 'processing' ? 'active' : ''
            }`}
            onClick={() => setSection('processing')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Flame size={16} /> Processing Orders
            </span>
            <span className="panel-count-pill gold">
              {processingRounds.length}
            </span>
          </button>

          <button
            type="button"
            className={`panel-nav-btn ${section === 'ready' ? 'active' : ''}`}
            onClick={() => setSection('ready')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <PackageCheck size={16} /> Ready to Serve
            </span>
            <span className="panel-count-pill">{readyRounds.length}</span>
          </button>

          <button
            type="button"
            className={`panel-nav-btn ${
              section === 'unpaid_tabs' ? 'active' : ''
            }`}
            onClick={() => setSection('unpaid_tabs')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Receipt size={16} /> Payment Pending Tabs
            </span>
            <span className="panel-count-pill gold">
              {unpaidActiveOrders.length}
            </span>
          </button>

          <button
            type="button"
            className={`panel-nav-btn ${
              section === 'completed' ? 'active' : ''
            }`}
            onClick={() => setSection('completed')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <CheckCircle2 size={16} /> Completed Orders
            </span>
            <span className="panel-count-pill">{completedOrders.length}</span>
          </button>

          <button
            type="button"
            className={`panel-nav-btn ${section === 'alerts' ? 'active' : ''}`}
            onClick={() => setSection('alerts')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <BellRing size={16} /> Table Alerts
            </span>
            <span
              className={`panel-count-pill ${
                pendingAlerts.length > 0 ? 'urgent' : ''
              }`}
            >
              {pendingAlerts.length}
            </span>
          </button>

          <div className="panel-nav-group-label">Restaurant Setup</div>
          <button
            type="button"
            className={`panel-nav-btn ${section === 'menu' ? 'active' : ''}`}
            onClick={() => setSection('menu')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <UtensilsCrossed size={16} /> Menu &amp; ₹ Pricing
            </span>
          </button>

          <button
            type="button"
            className={`panel-nav-btn ${section === 'qr' ? 'active' : ''}`}
            onClick={() => setSection('qr')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <QrCode size={16} /> Table QR Codes
            </span>
          </button>

          <button
            type="button"
            className={`panel-nav-btn ${
              section === 'settings' ? 'active' : ''
            }`}
            onClick={() => setSection('settings')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Settings size={16} /> Branding &amp; UPI
            </span>
          </button>
        </nav>
      </aside>

      {/* MAIN ADMIN PANEL AREA */}
      <main className="panel-main">
        {/* SECTION 1: DEDICATED REVENUE SYSTEM */}
        {section === 'revenue' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Financial Intelligence</p>
                <h1 className="staff-title">Revenue &amp; GST Billing System</h1>
              </div>
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-label">Collected Revenue (Paid)</div>
                <div className="stat-value" style={{ color: '#4ade80' }}>
                  {formatINR(revenueAnalytics.collectedRevenue, currency)}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {revenueAnalytics.paidCount} settled orders
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Pending Active Tabs (Unpaid)</div>
                <div className="stat-value">
                  {formatINR(revenueAnalytics.pendingRevenue, currency)}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {revenueAnalytics.unpaidCount} open dining tables
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Gross Order Volume</div>
                <div className="stat-value">
                  {formatINR(revenueAnalytics.grossVolume, currency)}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  Avg Ticket: {formatINR(revenueAnalytics.avgOrderValue, currency)}
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Total GST (5% CGST+SGST)</div>
                <div className="stat-value">
                  {formatINR(revenueAnalytics.totalGst, currency)}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  2.5% CGST + 2.5% SGST
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                gap: 20,
              }}
            >
              {/* PAYMENT MODE BREAKDOWN */}
              <div className="stat-card">
                <h3
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: '1.4rem',
                    color: 'var(--gold-light)',
                    marginBottom: 14,
                  }}
                >
                  Collected Revenue by Payment Mode
                </h3>
                {[
                  { label: 'UPI QR / GPay / PhonePe', val: revenueAnalytics.byPayment.upi },
                  { label: 'Card / NetBanking', val: revenueAnalytics.byPayment.card },
                  { label: 'Cash / Table POS', val: revenueAnalytics.byPayment.cash },
                ].map((row) => {
                  const pct =
                    revenueAnalytics.collectedRevenue > 0
                      ? Math.round((row.val / revenueAnalytics.collectedRevenue) * 100)
                      : 0;
                  return (
                    <div key={row.label} style={{ marginBottom: 14 }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.85rem',
                        }}
                      >
                        <span>{row.label}</span>
                        <strong>
                          {formatINR(row.val, currency)} ({pct}%)
                        </strong>
                      </div>
                      <div className="revenue-bar-track">
                        <div
                          className="revenue-bar-fill"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* TOP SELLING DISHES */}
              <div className="stat-card">
                <h3
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: '1.4rem',
                    color: 'var(--gold-light)',
                    marginBottom: 14,
                  }}
                >
                  Top Revenue Dishes
                </h3>
                {revenueAnalytics.topDishes.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                    Sales breakdown will appear once orders are placed.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {revenueAnalytics.topDishes.map((d) => (
                      <div
                        key={d.name}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.88rem',
                          paddingBottom: 8,
                          borderBottom: '1px solid rgba(255,255,255,0.05)',
                        }}
                      >
                        <span>
                          {d.name}{' '}
                          <span style={{ color: 'var(--text-dim)' }}>
                            ({d.qty} sold)
                          </span>
                        </span>
                        <strong style={{ color: 'var(--gold-light)' }}>
                          {formatINR(d.revenue, currency)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* TABLE-WISE REVENUE */}
              <div className="stat-card">
                <h3
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: '1.4rem',
                    color: 'var(--gold-light)',
                    marginBottom: 14,
                  }}
                >
                  Table-Wise Revenue
                </h3>
                {revenueAnalytics.tableBreakdown.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                    No table orders recorded yet.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {revenueAnalytics.tableBreakdown.map((t) => (
                      <div
                        key={t.table}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.88rem',
                          paddingBottom: 8,
                          borderBottom: '1px solid rgba(255,255,255,0.05)',
                        }}
                      >
                        <span>
                          {t.table}{' '}
                          <span style={{ color: 'var(--text-dim)' }}>
                            ({t.orders} {t.orders === 1 ? 'session' : 'sessions'})
                          </span>
                        </span>
                        <strong style={{ color: 'var(--gold-light)' }}>
                          {formatINR(t.revenue, currency)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SECTION 2: PENDING ORDERS */}
        {section === 'pending' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Awaiting Kitchen Acceptance</p>
                <h1 className="staff-title">Pending Orders ({pendingRounds.length})</h1>
              </div>
            </div>
            {renderAdminRounds(
              pendingRounds,
              'No pending orders waiting for acceptance.'
            )}
          </div>
        )}

        {/* SECTION 3: PROCESSING ORDERS */}
        {section === 'processing' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Currently Preparing in Kitchen</p>
                <h1 className="staff-title">
                  Processing Orders ({processingRounds.length})
                </h1>
              </div>
            </div>
            {renderAdminRounds(
              processingRounds,
              'No orders are currently in processing.'
            )}
          </div>
        )}

        {/* SECTION 4: READY TO SERVE */}
        {section === 'ready' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Prepared &amp; Plated</p>
                <h1 className="staff-title">Ready to Serve ({readyRounds.length})</h1>
              </div>
            </div>
            {renderAdminRounds(
              readyRounds,
              'No dishes currently waiting to be served.'
            )}
          </div>
        )}

        {/* SECTION 5: PAYMENT PENDING ACTIVE TABLE TABS */}
        {section === 'unpaid_tabs' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Open Dining Sessions</p>
                <h1 className="staff-title">
                  Payment Pending Table Tabs ({unpaidActiveOrders.length})
                </h1>
              </div>
            </div>
            {unpaidActiveOrders.length === 0 ? (
              <div
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '50px 24px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                }}
              >
                No unpaid active table orders right now.
              </div>
            ) : (
              <div className="kds-grid">
                {unpaidActiveOrders.map((order) => (
                  <div
                    key={order.id}
                    className="kds-ticket"
                    style={{ borderTop: '4px solid var(--gold-primary)' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span className="popular-tag">
                        Table {order.tableNumber} · {order.tableCode}
                      </span>
                      <span
                        style={{
                          color: '#fbbf24',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}
                      >
                        ● PAYMENT PENDING
                      </span>
                    </div>
                    <h3 style={{ fontSize: '1.2rem' }}>
                      Order #{order.orderNumber}{' '}
                      {order.guestName ? `· ${order.guestName}` : ''}
                    </h3>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                      {order.rounds?.length || 1} Batches ·{' '}
                      {order.items.reduce((s, i) => s + i.quantity, 0)} Items
                    </div>
                    <div
                      style={{
                        fontSize: '1.2rem',
                        fontWeight: 700,
                        color: 'var(--gold-light)',
                      }}
                    >
                      Bill Due: {formatINR(order.total, currency)} (incl. 5% GST)
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn-gold"
                        style={{ flex: 1, padding: '10px 12px', fontSize: '0.82rem' }}
                        onClick={() => handleSettleOrder(order, 'upi_instant')}
                      >
                        Mark Paid (UPI)
                      </button>
                      <button
                        type="button"
                        className="btn-glass"
                        style={{ flex: 1, padding: '10px 12px', fontSize: '0.82rem' }}
                        onClick={() => handleSettleOrder(order, 'cash_or_pos')}
                      >
                        Mark Paid (Cash/POS)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SECTION 6: COMPLETED & PAID ORDERS */}
        {section === 'completed' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Settled Invoices</p>
                <h1 className="staff-title">
                  Completed Orders ({completedOrders.length})
                </h1>
              </div>
            </div>
            {completedOrders.length === 0 ? (
              <div
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '50px 24px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                }}
              >
                No completed orders yet.
              </div>
            ) : (
              <div className="kds-grid">
                {completedOrders.map((order) => (
                  <div key={order.id} className="kds-ticket">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span className="popular-tag">
                        Table {order.tableNumber} · {order.tableCode}
                      </span>
                      <span
                        style={{
                          color: '#4ade80',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}
                      >
                        PAID ✓
                      </span>
                    </div>
                    <h3 style={{ fontSize: '1.15rem' }}>
                      Order #{order.orderNumber}{' '}
                      {order.guestName ? `· ${order.guestName}` : ''}
                    </h3>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.88rem',
                        paddingTop: 8,
                        borderTop: '1px solid rgba(255,255,255,0.06)',
                      }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>
                        Mode: {order.paymentMethod || 'Paid'}
                      </span>
                      <strong style={{ color: 'var(--gold-light)' }}>
                        {formatINR(order.total, currency)}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SECTION 7: TABLE ALERTS */}
        {section === 'alerts' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Customer Assistance</p>
                <h1 className="staff-title">Table Service Alerts</h1>
              </div>
            </div>
            {pendingAlerts.length === 0 ? (
              <div
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '48px 24px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                }}
              >
                No pending customer alerts.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {pendingAlerts.map((reqItem) => (
                  <div
                    key={reqItem.id}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--radius-md)',
                      padding: '16px 20px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <strong style={{ color: 'var(--gold-light)' }}>
                        Table {reqItem.tableNumber}
                      </strong>{' '}
                      —{' '}
                      {reqItem.type === 'water'
                        ? 'Requested Water'
                        : 'Requested Server Assistance'}
                    </div>
                    <button
                      type="button"
                      className="btn-gold"
                      onClick={() =>
                        resolveServiceRequest(reqItem.id).then(() =>
                          showToast('Resolved table request')
                        )
                      }
                    >
                      <Check size={15} /> Resolve
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SECTION 8: MENU & INR PRICING */}
        {section === 'menu' && (
          <div style={{ display: 'grid', gap: 24 }}>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Catalog Management</p>
                <h1 className="staff-title">Menu &amp; ₹ Pricing</h1>
              </div>
            </div>

            <form
              onSubmit={handleCreateDish}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: 22,
                display: 'grid',
                gap: 14,
              }}
            >
              <h3
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: '1.5rem',
                  color: 'var(--gold-light)',
                }}
              >
                Add New Dish (Indian Rupees ₹)
              </h3>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: 12,
                }}
              >
                <input
                  type="text"
                  required
                  className="form-input"
                  placeholder="Dish Name *"
                  value={dishForm.name}
                  onChange={(e) =>
                    setDishForm({ ...dishForm, name: e.target.value })
                  }
                />
                <select
                  className="form-select"
                  value={dishForm.categoryId}
                  onChange={(e) =>
                    setDishForm({ ...dishForm, categoryId: e.target.value })
                  }
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="1"
                  required
                  className="form-input"
                  placeholder="Price in ₹ (e.g. 545) *"
                  value={dishForm.price}
                  onChange={(e) =>
                    setDishForm({ ...dishForm, price: e.target.value })
                  }
                />
                <select
                  className="form-select"
                  value={dishForm.dietary}
                  onChange={(e) =>
                    setDishForm({ ...dishForm, dietary: e.target.value })
                  }
                >
                  <option value="Veg">Veg</option>
                  <option value="Non-Veg">Non-Veg</option>
                </select>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                <input
                  type="text"
                  className="form-input"
                  placeholder="Image URL or /images/dish.jpg (optional)"
                  value={dishForm.image}
                  onChange={(e) =>
                    setDishForm({ ...dishForm, image: e.target.value })
                  }
                />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Prep time (e.g. 15 min)"
                  value={dishForm.prepTime}
                  onChange={(e) =>
                    setDishForm({ ...dishForm, prepTime: e.target.value })
                  }
                />
              </div>

              <textarea
                rows={2}
                className="form-textarea"
                placeholder="Dish description..."
                value={dishForm.description}
                onChange={(e) =>
                  setDishForm({ ...dishForm, description: e.target.value })
                }
              />

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: '0.86rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={dishForm.popular}
                    onChange={(e) =>
                      setDishForm({ ...dishForm, popular: e.target.checked })
                    }
                  />
                  Mark as Bestseller
                </label>

                <button type="submit" className="btn-gold">
                  <Plus size={16} /> Publish Dish
                </button>
              </div>
            </form>

            <div style={{ display: 'grid', gap: 10 }}>
              {menuItems.map((dish) => (
                <div
                  key={dish.id}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '14px 18px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                      {dish.name}{' '}
                      <span
                        style={{ color: 'var(--gold-light)', marginLeft: 6 }}
                      >
                        {formatINR(dish.price, currency)}
                      </span>
                    </div>
                    <div
                      style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}
                    >
                      {dish.dietary} · {dish.prepTime}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className={`filter-chip ${dish.inStock ? 'active' : ''}`}
                      onClick={() => handleToggleStock(dish)}
                    >
                      {dish.inStock ? '● In Stock' : '○ Sold Out'}
                    </button>
                    <button
                      type="button"
                      className="icon-close"
                      onClick={() => handleDeleteDish(dish)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SECTION 9: SEPARATE TABLE QR CODES */}
        {section === 'qr' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Per-Table QR Generator</p>
                <h1 className="staff-title">
                  Separate Table QR Codes ({tables.length})
                </h1>
              </div>
              <button
                type="button"
                className="btn-glass"
                onClick={() => window.print()}
              >
                <Printer size={15} color="var(--gold-primary)" />
                <span>Print All Table QRs</span>
              </button>
            </div>

            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: 20,
                marginBottom: 22,
                display: 'grid',
                gap: 16,
              }}
            >
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.8rem',
                    color: 'var(--gold-primary)',
                    fontWeight: 700,
                    marginBottom: 6,
                  }}
                >
                  Customer Ordering Base URL (Each table QR opens /table/&lt;N&gt; with pre-filled table number)
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                />
              </div>

              <form
                onSubmit={handleCreateTable}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  alignItems: 'center',
                }}
              >
                <input
                  type="text"
                  required
                  className="form-input"
                  style={{ maxWidth: 145 }}
                  placeholder="Table # (e.g. 9)"
                  value={newTableNum}
                  onChange={(e) => setNewTableNum(e.target.value)}
                />
                <input
                  type="text"
                  className="form-input"
                  style={{ flex: 1, minWidth: 210 }}
                  placeholder="Zone Label (e.g. Table 09 · Rooftop)"
                  value={newTableLabel}
                  onChange={(e) => setNewTableLabel(e.target.value)}
                />
                <input
                  type="number"
                  min="1"
                  max="24"
                  className="form-input"
                  style={{ maxWidth: 110 }}
                  placeholder="Seats"
                  value={newTableSeats}
                  onChange={(e) => setNewTableSeats(e.target.value)}
                />
                <button type="submit" className="btn-gold">
                  <Plus size={16} /> Generate Table QR
                </button>
              </form>
            </div>

            <div className="qr-grid">
              {tables.map((tbl) => (
                <TableQrCard
                  key={tbl.id}
                  table={tbl}
                  restaurantName={restaurant.name}
                  baseUrl={baseUrl}
                  onDeleteTable={handleDeleteTable}
                  showToast={showToast}
                />
              ))}
            </div>
          </div>
        )}

        {/* SECTION 10: BRANDING & UPI SETTINGS */}
        {section === 'settings' && (
          <div>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Configuration</p>
                <h1 className="staff-title">Restaurant Branding &amp; UPI</h1>
              </div>
            </div>

            <form
              onSubmit={handleSaveProfile}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: 24,
                display: 'grid',
                gap: 16,
                maxWidth: 680,
              }}
            >
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.8rem',
                    color: 'var(--text-muted)',
                    marginBottom: 6,
                  }}
                >
                  Restaurant Name
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={profileForm.name}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, name: e.target.value })
                  }
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.8rem',
                    color: 'var(--text-muted)',
                    marginBottom: 6,
                  }}
                >
                  Eyebrow / Subtitle
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={profileForm.subtitle}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, subtitle: e.target.value })
                  }
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.8rem',
                    color: 'var(--text-muted)',
                    marginBottom: 6,
                  }}
                >
                  Hero Welcome Tagline
                </label>
                <textarea
                  rows={2}
                  className="form-textarea"
                  value={profileForm.tagline}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, tagline: e.target.value })
                  }
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 12,
                }}
              >
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.8rem',
                      color: 'var(--text-muted)',
                      marginBottom: 6,
                    }}
                  >
                    Merchant UPI ID
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={profileForm.upiId}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, upiId: e.target.value })
                    }
                  />
                </div>

                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.8rem',
                      color: 'var(--text-muted)',
                      marginBottom: 6,
                    }}
                  >
                    Service Hours
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={profileForm.serviceHours}
                    onChange={(e) =>
                      setProfileForm({
                        ...profileForm,
                        serviceHours: e.target.value,
                      })
                    }
                  />
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.8rem',
                    color: 'var(--text-muted)',
                    marginBottom: 6,
                  }}
                >
                  Waiters / Servers List (comma-separated)
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Aarav Sharma, Rohan Verma, Priya Nair"
                  value={profileForm.waitersText || ''}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      waitersText: e.target.value,
                    })
                  }
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.8rem',
                    color: 'var(--text-muted)',
                    marginBottom: 6,
                  }}
                >
                  Hero Background Image Path
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={profileForm.heroImage}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      heroImage: e.target.value,
                    })
                  }
                />
              </div>

              <div>
                <button type="submit" className="btn-gold">
                  <Save size={16} /> Save Restaurant Details
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
