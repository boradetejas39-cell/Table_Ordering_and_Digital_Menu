import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Inbox,
  PackageCheck,
  UserCheck,
  Utensils,
  UtensilsCrossed,
} from 'lucide-react';
import {
  resolveServiceRequest,
  updateMenuItem,
  updateOrderStatus,
} from '../api/client.js';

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

function extractRounds(orders) {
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
}

export default function KitchenView({ state, showToast }) {
  const {
    restaurant,
    orders,
    serviceRequests,
    menuItems,
    categories,
    waiters = ['Aarav Sharma', 'Rohan Verma', 'Priya Nair', 'Vikram Singh', 'Ananya Joshi'],
  } = state;
  const [section, setSection] = useState('pending');

  const handleAssignWaiter = async (order, round, newWaiter) => {
    try {
      await updateOrderStatus(order.id, {
        roundId: round?.id,
        waiterName: newWaiter,
      });
      showToast(`Assigned waiter ${newWaiter} to Table ${order.tableNumber}`);
    } catch {
      showToast('Failed to assign waiter');
    }
  };

  const allRounds = useMemo(() => extractRounds(orders), [orders]);

  // Separate kitchen order queues (NO revenue or rupee prices exposed)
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

  const servedRounds = useMemo(
    () => allRounds.filter(({ round }) => round.status === 'served'),
    [allRounds]
  );

  const pendingAlerts = useMemo(
    () => serviceRequests.filter((r) => r.status === 'pending'),
    [serviceRequests]
  );

  const handleRoundAdvance = async (order, round, nextStatus, label) => {
    try {
      await updateOrderStatus(order.id, {
        roundId: round.id,
        roundStatus: nextStatus,
      });
      showToast(
        `Table ${order.tableNumber} · KOT #${round.kotNumber} moved to ${label}`
      );
    } catch {
      showToast('Failed to update order status');
    }
  };

  const handleResolveAlert = async (reqItem) => {
    try {
      await resolveServiceRequest(reqItem.id, {
        quantity: reqItem.quantity || 1,
      });
      showToast(
        reqItem.type === 'water'
          ? `Delivered ${reqItem.quantity || 1}× Water Bottle to Table ${
              reqItem.tableNumber
            } (added to table bill)`
          : `Resolved Table ${reqItem.tableNumber} service request`
      );
    } catch {
      showToast('Failed to resolve request');
    }
  };

  const handleToggleDishStock = async (dish) => {
    try {
      await updateMenuItem(dish.id, { inStock: !dish.inStock });
      showToast(
        `${dish.name} marked ${!dish.inStock ? 'In Stock' : 'Sold Out (86)'}`
      );
    } catch {
      showToast('Could not update dish stock');
    }
  };

  const renderTicketGrid = (list, emptyTitle, emptyDesc) => {
    if (list.length === 0) {
      return (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '56px 24px',
            textAlign: 'center',
            color: 'var(--text-muted)',
          }}
        >
          <ChefHat
            size={38}
            color="var(--gold-primary)"
            style={{ marginBottom: 12 }}
          />
          <h3 style={{ color: 'var(--text-ivory)', marginBottom: 6 }}>
            {emptyTitle}
          </h3>
          <p style={{ fontSize: '0.9rem' }}>{emptyDesc}</p>
        </div>
      );
    }

    return (
      <div className="kds-grid">
        {list.map(({ order, round }) => (
          <div key={round.id} className={`kds-ticket status-${round.status}`}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    gap: 6,
                    alignItems: 'center',
                    marginBottom: 6,
                  }}
                >
                  <span className="popular-tag">
                    Table {order.tableNumber} · {order.tableCode}
                  </span>
                  <span
                    style={{
                      padding: '3px 9px',
                      borderRadius: '999px',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      background:
                        round.roundNumber > 1
                          ? 'rgba(168, 85, 247, 0.2)'
                          : 'rgba(216, 164, 103, 0.16)',
                      color:
                        round.roundNumber > 1 ? '#d8b4fe' : 'var(--gold-light)',
                    }}
                  >
                    Batch {round.roundNumber}
                  </span>
                </div>
                <h3 style={{ fontSize: '1.16rem', fontWeight: 700 }}>
                  KOT #{round.kotNumber}
                  {order.guestName ? ` · ${order.guestName}` : ''}
                </h3>
                {(order.memberCount || order.guestPhone) && (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {order.memberCount ? `${order.memberCount} Members Seated` : ''}
                    {order.memberCount && order.guestPhone ? ' · ' : ''}
                    {order.guestPhone ? order.guestPhone : ''}
                  </div>
                )}
              </div>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.76rem',
                  color: 'var(--text-muted)',
                }}
              >
                <Clock size={13} />
                {formatElapsed(round.createdAt)}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                padding: '12px 0',
                borderTop: '1px solid rgba(255,255,255,0.06)',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
              }}
            >
              {round.items.map((item, idx) => (
                <div key={idx}>
                  <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>
                    <span
                      style={{ color: 'var(--gold-light)', marginRight: 6 }}
                    >
                      {item.quantity}×
                    </span>
                    {item.name}
                  </div>
                  {item.selectedAddons?.length > 0 && (
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: 'var(--gold-primary)',
                        marginLeft: 24,
                      }}
                    >
                      + {item.selectedAddons.map((a) => a.name).join(', ')}
                    </div>
                  )}
                  {item.note && (
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: '#f87171',
                        marginLeft: 24,
                        fontWeight: 600,
                      }}
                    >
                      Chef Note: {item.note}
                    </div>
                  )}
                </div>
              ))}

              {round.notes && (
                <div
                  style={{
                    marginTop: 4,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(224, 159, 62, 0.12)',
                    fontSize: '0.8rem',
                    color: 'var(--gold-light)',
                  }}
                >
                  <strong>Kitchen Note:</strong> {round.notes}
                </div>
              )}
            </div>

            {/* WAITER BRINGING THIS ORDER */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: '0.8rem',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: 'var(--text-muted)',
                }}
              >
                <UserCheck size={14} color="var(--gold-primary)" />
                Waiter:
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

            {round.status === 'received' && (
              <button
                type="button"
                className="btn-gold"
                style={{ width: '100%', padding: '11px 16px' }}
                onClick={() =>
                  handleRoundAdvance(order, round, 'preparing', 'Processing')
                }
              >
                <Flame size={16} />
                <span>Accept &amp; Move to Processing</span>
              </button>
            )}

            {round.status === 'preparing' && (
              <button
                type="button"
                className="btn-gold"
                style={{ width: '100%', padding: '11px 16px' }}
                onClick={() =>
                  handleRoundAdvance(order, round, 'ready', 'Ready to Serve')
                }
              >
                <Utensils size={16} />
                <span>Mark Dish Ready to Serve</span>
              </button>
            )}

            {round.status === 'ready' && (
              <button
                type="button"
                className="btn-gold"
                style={{ width: '100%', padding: '11px 16px' }}
                onClick={() =>
                  handleRoundAdvance(order, round, 'served', 'Served')
                }
              >
                <Check size={16} />
                <span>Confirm Served to Table {order.tableNumber}</span>
              </button>
            )}

            {round.status === 'served' && (
              <div
                style={{
                  textAlign: 'center',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  color: '#4ade80',
                }}
              >
                ✓ Served at Table {order.tableNumber}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="panel-shell">
      {/* KITCHEN SIDEBAR (NO REVENUE SECTION) */}
      <aside className="panel-sidebar">
        <div className="panel-brand">
          <div className="panel-brand-role">Kitchen Display Panel</div>
          <div className="panel-brand-name">{restaurant.name}</div>
        </div>

        <nav className="panel-nav">
          <div className="panel-nav-group-label">Order Pipeline</div>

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
            className={`panel-nav-btn ${section === 'served' ? 'active' : ''}`}
            onClick={() => setSection('served')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <CheckCircle2 size={16} /> Served Orders
            </span>
            <span className="panel-count-pill">{servedRounds.length}</span>
          </button>

          <div className="panel-nav-group-label">Floor &amp; Stock</div>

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

          <button
            type="button"
            className={`panel-nav-btn ${section === 'stock' ? 'active' : ''}`}
            onClick={() => setSection('stock')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <UtensilsCrossed size={16} /> Dish Stock (86)
            </span>
            <span className="panel-count-pill">
              {menuItems.filter((m) => !m.inStock).length} Out
            </span>
          </button>
        </nav>
      </aside>

      {/* MAIN KITCHEN CONTENT */}
      <main className="panel-main">
        {/* KPI COUNTERS (OPERATIONAL ONLY — ZERO REVENUE SHOWN) */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">Pending KOTs</div>
            <div className="stat-value">{pendingRounds.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Cooking / Processing</div>
            <div className="stat-value">{processingRounds.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Ready for Pickup</div>
            <div className="stat-value">{readyRounds.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Table Service Calls</div>
            <div className="stat-value">{pendingAlerts.length}</div>
          </div>
        </div>

        {section === 'pending' && (
          <>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Incoming Queue</p>
                <h1 className="staff-title">Pending Orders</h1>
              </div>
            </div>
            {renderTicketGrid(
              pendingRounds,
              'No Pending Orders Waiting',
              'Newly placed customer orders and additional batches appear here automatically.'
            )}
          </>
        )}

        {section === 'processing' && (
          <>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Active Preparation</p>
                <h1 className="staff-title">Processing Orders</h1>
              </div>
            </div>
            {renderTicketGrid(
              processingRounds,
              'No Orders Currently Cooking',
              'Accept a pending order to move it into active kitchen processing.'
            )}
          </>
        )}

        {section === 'ready' && (
          <>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Pass / Pickup Counter</p>
                <h1 className="staff-title">Ready to Serve</h1>
              </div>
            </div>
            {renderTicketGrid(
              readyRounds,
              'No Dishes Waiting at the Pass',
              'Dishes marked ready in Processing appear here for table service delivery.'
            )}
          </>
        )}

        {section === 'served' && (
          <>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Completed Kitchen Batches</p>
                <h1 className="staff-title">Served Orders</h1>
              </div>
            </div>
            {renderTicketGrid(
              servedRounds,
              'No Served Batches Yet',
              'Batches delivered to tables are logged here.'
            )}
          </>
        )}

        {section === 'alerts' && (
          <>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Floor Requests</p>
                <h1 className="staff-title">Customer Table Alerts</h1>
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
                No active table requests right now.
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
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '1.05rem',
                          color: 'var(--gold-light)',
                        }}
                      >
                        Table {reqItem.tableNumber}
                      </div>
                      <div style={{ fontSize: '0.9rem', color: 'var(--text-ivory)' }}>
                        {reqItem.type === 'water'
                          ? `Requested ${reqItem.quantity || 1}× Water Bottle${
                              reqItem.note ? ` (${reqItem.note})` : ''
                            }`
                          : reqItem.type === 'bill'
                          ? 'Requested Bill Assistance'
                          : 'Called Server to Table'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-gold"
                      onClick={() => handleResolveAlert(reqItem)}
                    >
                      <Check size={15} />{' '}
                      {reqItem.type === 'water'
                        ? 'Deliver Bottle & Resolve'
                        : 'Mark Attended'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {section === 'stock' && (
          <>
            <div className="staff-header">
              <div>
                <p className="hero-eyebrow">Kitchen Availability Control</p>
                <h1 className="staff-title">Quick Dish Stock Toggle</h1>
              </div>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {menuItems.map((dish) => {
                const catName =
                  categories.find((c) => c.id === dish.categoryId)?.name || '';
                return (
                  <div
                    key={dish.id}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '14px 18px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                        {dish.name}
                      </div>
                      <div
                        style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}
                      >
                        {catName} · {dish.dietary} · Prep {dish.prepTime}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`filter-chip ${dish.inStock ? 'active' : ''}`}
                      onClick={() => handleToggleDishStock(dish)}
                    >
                      {dish.inStock ? '● In Stock' : '○ Sold Out (86)'}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
