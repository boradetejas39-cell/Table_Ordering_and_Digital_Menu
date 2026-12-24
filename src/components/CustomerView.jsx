import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Flame,
  GlassWater,
  Lock,
  Minus,
  PackageCheck,
  Plus,
  PlusCircle,
  Receipt,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  createServiceRequest,
  notifyTableQrScan,
  placeOrder,
  updateOrderStatus,
} from '../api/client.js';
import { formatINR } from '../utils/currency.js';

const ORDER_PHASES = [
  { key: 'received', label: 'Pending', sub: 'Order Placed' },
  { key: 'preparing', label: 'Processing', sub: 'Cooking in Kitchen' },
  { key: 'ready', label: 'Ready', sub: 'Ready to Serve' },
  { key: 'served', label: 'Served', sub: 'At Your Table' },
];

const ROUND_STATUS_LABELS = {
  received: 'Pending (Order Placed)',
  preparing: 'Processing (In Kitchen)',
  ready: 'Ready (Plated for Service)',
  served: 'Served at Table ✓',
};

function makeSignature(menuItemId, addons = [], note = '') {
  const addonKey = [...addons]
    .map((a) => a.name)
    .sort()
    .join('|');
  return `${menuItemId}::${addonKey}::${note.trim().toLowerCase()}`;
}

export default function CustomerView({
  state,
  tableNumber,
  scannedQrCode,
  isQrScan,
  showToast,
}) {
  const { restaurant, categories, menuItems, tables, orders } = state;
  const currency = restaurant.currency || '₹';
  const storageKey = `qr_table_cart_v3_${tableNumber}`;

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [dietFilter, setDietFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Optional Dish Customization Modal (only opened when customer taps "Customize")
  const [activeDish, setActiveDish] = useState(null);
  const [dishQty, setDishQty] = useState(1);
  const [selectedAddons, setSelectedAddons] = useState([]);
  const [dishNote, setDishNote] = useState('');

  // Multi-item Cart persisted per table so items never disappear
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setCart(saved ? JSON.parse(saved) : []);
    } catch {
      setCart([]);
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart, storageKey]);

  const [cartOpen, setCartOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [memberCount, setMemberCount] = useState(2);
  const [formError, setFormError] = useState('');
  const nameInputRef = useRef(null);
  const phoneInputRef = useRef(null);
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const [waterModalOpen, setWaterModalOpen] = useState(false);
  const [waterBottleQty, setWaterBottleQty] = useState(1);
  const [waterTempNote, setWaterTempNote] = useState('Room Temperature');

  // Final Combined Running Bill & Payment Modal
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('upi_instant');
  const [upiQrUrl, setUpiQrUrl] = useState('');
  const [settlingBill, setSettlingBill] = useState(false);
  const [lastPaidReceipt, setLastPaidReceipt] = useState(null);

  // Pre-filled Table Metadata resolved directly from the scanned QR code
  const currentTableObj = useMemo(
    () =>
      tables.find((t) => String(t.number) === String(tableNumber)) || {
        number: String(tableNumber),
        code: scannedQrCode || `TBL-${String(tableNumber).padStart(2, '0')}`,
        label: `Table ${String(tableNumber).padStart(2, '0')}`,
        seats: 4,
      },
    [tables, tableNumber, scannedQrCode]
  );

  // THE ACTIVE RUNNING ORDER FOR THIS TABLE (stays active until paymentStatus === 'paid'!)
  const activeOrder = useMemo(
    () =>
      orders.find(
        (o) =>
          String(o.tableNumber) === String(tableNumber) &&
          o.paymentStatus !== 'paid' &&
          o.status !== 'completed' &&
          o.status !== 'cancelled'
      ) || null,
    [orders, tableNumber]
  );

  // Auto-fill Guest Name, Phone & Seated Member Count when adding more items to an existing active order
  useEffect(() => {
    if (activeOrder) {
      if (activeOrder.guestName && !guestName) setGuestName(activeOrder.guestName);
      if (activeOrder.guestPhone && !guestPhone) setGuestPhone(activeOrder.guestPhone);
      if (activeOrder.memberCount) setMemberCount(Number(activeOrder.memberCount));
    }
  }, [activeOrder, guestName, guestPhone]);

  // Immediately notify backend when customer scans a table's QR code so Admin sees Green Dot (Booked) live!
  useEffect(() => {
    if (!isQrScan || !tableNumber) return;
    notifyTableQrScan({
      tableNumber: String(tableNumber),
      tableCode: currentTableObj.code,
    }).catch(() => {});
  }, [isQrScan, tableNumber, currentTableObj.code]);

  // Dynamic UPI QR for combined running bill
  useEffect(() => {
    if (!billModalOpen || !activeOrder || activeOrder.total <= 0) return;
    const upiId = restaurant.upiId || 'aureliadining@upi';
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
      restaurant.name || 'Restaurant'
    )}&am=${activeOrder.total}&cu=INR&tn=${encodeURIComponent(
      `Table ${tableNumber} Order #${activeOrder.orderNumber}`
    )}`;

    QRCode.toDataURL(upiUri, {
      width: 240,
      margin: 1,
      color: { dark: '#160f0a', light: '#fff8ef' },
    })
      .then(setUpiQrUrl)
      .catch(() => {});
  }, [billModalOpen, activeOrder, restaurant.upiId, restaurant.name, tableNumber]);

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) return false;
      if (dietFilter === 'Veg' && item.dietary !== 'Veg') return false;
      if (dietFilter === 'Non-Veg' && item.dietary !== 'Non-Veg') return false;
      if (dietFilter === 'popular' && !item.popular) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [menuItems, selectedCategory, dietFilter, searchQuery]);

  const groupedCategories = useMemo(() => {
    return categories
      .map((cat) => ({
        ...cat,
        items: filteredItems.filter((i) => i.categoryId === cat.id),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [categories, filteredItems]);

  // Map of menuItemId -> total quantity currently in cart (so every dish card shows live [- N +] stepper!)
  const itemQtyMap = useMemo(() => {
    const map = {};
    for (const entry of cart) {
      map[entry.menuItemId] = (map[entry.menuItemId] || 0) + entry.quantity;
    }
    return map;
  }, [cart]);

  const cartTotals = useMemo(() => {
    const count = cart.reduce((acc, item) => acc + item.quantity, 0);
    const subtotal = cart.reduce((acc, item) => {
      const addonsCost = (item.selectedAddons || []).reduce(
        (s, a) => s + Number(a.price || 0),
        0
      );
      return acc + (item.price + addonsCost) * item.quantity;
    }, 0);
    const taxRate = Number(restaurant.taxRate ?? 0.05);
    const cgst = Math.round(subtotal * (taxRate / 2));
    const sgst = Math.round(subtotal * (taxRate / 2));
    const tax = cgst + sgst;
    const total = Math.round(subtotal + tax);
    return { count, subtotal, cgst, sgst, tax, total };
  }, [cart, restaurant.taxRate]);

  const nextRoundNumber = activeOrder ? (activeOrder.rounds?.length || 1) + 1 : 1;

  // Core helper: adds/merges any dish into the multi-item cart
  const upsertCartItem = (dish, qtyToAdd = 1, addons = [], note = '') => {
    if (!dish || dish.inStock === false) return;
    const sig = makeSignature(dish.id, addons, note);

    setCart((prev) => {
      const existingIdx = prev.findIndex((item) => item.signature === sig);
      if (existingIdx !== -1) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: updated[existingIdx].quantity + qtyToAdd,
        };
        return updated;
      }
      return [
        ...prev,
        {
          cartItemId: `${dish.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          signature: sig,
          menuItemId: dish.id,
          name: dish.name,
          price: Number(dish.price),
          quantity: qtyToAdd,
          selectedAddons: addons,
          note: note.trim(),
        },
      ];
    });
  };

  // 1-Tap Quick Add directly from any Dish Card (no blocking modal!)
  const handleQuickIncrementDish = (dish) => {
    upsertCartItem(dish, 1, [], '');
  };

  // 1-Tap Quick Decrement directly from any Dish Card
  const handleQuickDecrementDish = (dish) => {
    setCart((prev) => {
      // Find last matching entry for this dish ID
      const idx = [...prev].reverse().findIndex((i) => i.menuItemId === dish.id);
      if (idx === -1) return prev;
      const realIdx = prev.length - 1 - idx;
      const target = prev[realIdx];
      if (target.quantity <= 1) {
        return prev.filter((_, i) => i !== realIdx);
      }
      return prev.map((item, i) =>
        i === realIdx ? { ...item, quantity: item.quantity - 1 } : item
      );
    });
  };

  // Optional customization modal for add-ons / special notes
  const openCustomizeModal = (dish) => {
    if (!dish.inStock) return;
    setActiveDish(dish);
    setDishQty(1);
    setSelectedAddons([]);
    setDishNote('');
  };

  const toggleAddon = (addon) => {
    setSelectedAddons((prev) => {
      const exists = prev.some((a) => a.name === addon.name);
      return exists ? prev.filter((a) => a.name !== addon.name) : [...prev, addon];
    });
  };

  const handleConfirmCustomizedDish = () => {
    if (!activeDish) return;
    upsertCartItem(activeDish, dishQty, selectedAddons, dishNote);
    showToast(`Added ${dishQty}× ${activeDish.name} to selection`);
    setActiveDish(null);
  };

  const updateCartQty = (cartItemId, delta) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartItemId === cartItemId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  // Quick-repeat an already ordered dish straight into the cart for the active order!
  const handleRepeatOrderedItem = (orderedItem) => {
    const liveMenuDish = menuItems.find((m) => m.id === orderedItem.menuItemId) || {
      id: orderedItem.menuItemId || `rep-${orderedItem.name}`,
      name: orderedItem.name,
      price: orderedItem.price,
      inStock: true,
    };
    upsertCartItem(
      liveMenuDish,
      1,
      orderedItem.selectedAddons || [],
      orderedItem.note || ''
    );
    showToast(`Added +1 ${orderedItem.name} — add more items or tap below to send to kitchen!`);
  };

  // Sends ALL selected cart items together in the same order (requires Name, Mobile Number & Member Count!)
  const handleSendDishesToKitchen = async (e) => {
    e.preventDefault();
    if (cart.length === 0 || submitting) return;

    const trimmedName = guestName.trim();
    if (!trimmedName) {
      setFormError('Please enter your name before confirming the order.');
      nameInputRef.current?.focus();
      showToast('Please enter your name before confirming the order.');
      return;
    }

    const trimmedPhone = guestPhone.trim();
    if (!trimmedPhone || trimmedPhone.replace(/\D/g, '').length < 10) {
      setFormError('Please enter a valid 10-digit mobile number.');
      phoneInputRef.current?.focus();
      showToast('Please enter your 10-digit mobile number.');
      return;
    }

    const pax = Math.max(1, Number(memberCount || 1));
    setFormError('');
    setSubmitting(true);
    try {
      const updatedOrder = await placeOrder({
        tableNumber: currentTableObj.number,
        tableCode: currentTableObj.code,
        guestName: trimmedName,
        guestPhone: trimmedPhone,
        memberCount: pax,
        items: cart,
        notes: orderNotes,
      });
      setCart([]);
      localStorage.removeItem(storageKey);
      setOrderNotes('');
      setCartOpen(false);
      setLastPaidReceipt(null);
      const latestRound = updatedOrder.rounds?.length || 1;
      showToast(
        latestRound > 1
          ? `Added new dishes to Active Order #${updatedOrder.orderNumber}!`
          : `Order #${updatedOrder.orderNumber} placed with ${updatedOrder.items.reduce(
              (s, i) => s + i.quantity,
              0
            )} items!`
      );
      window.scrollTo({ top: 420, behavior: 'smooth' });
    } catch (err) {
      showToast(err.message || 'Could not send dishes to kitchen');
    } finally {
      setSubmitting(false);
    }
  };

  // Completes final payment and closes the active table order session
  const handleCompletePayment = async () => {
    if (!activeOrder || settlingBill) return;
    setSettlingBill(true);
    try {
      const paidSnapshot = {
        orderNumber: activeOrder.orderNumber,
        tableLabel: currentTableObj.label,
        total: activeOrder.total,
      };
      await updateOrderStatus(activeOrder.id, {
        paymentStatus: 'paid',
        paymentMethod: payMethod,
      });
      setBillModalOpen(false);
      setLastPaidReceipt(paidSnapshot);
      setGuestName('');
      setGuestPhone('');
      showToast(
        `Payment of ${formatINR(paidSnapshot.total, currency)} complete! Table ${tableNumber} session closed.`
      );
    } catch {
      showToast('Could not complete payment. Please try again.');
    } finally {
      setSettlingBill(false);
    }
  };

  const handleServiceAction = async (type, label, extra = {}) => {
    if (requestBusy) return;
    setRequestBusy(true);
    try {
      await createServiceRequest({ tableNumber, type, ...extra });
      showToast(`${label} sent for Table ${tableNumber}`);
    } catch {
      showToast('Failed to send request. Please try again.');
    } finally {
      setRequestBusy(false);
    }
  };

  const handleConfirmWaterRequest = async () => {
    const qty = Math.max(1, Number(waterBottleQty || 1));
    await handleServiceAction(
      'water',
      `Requested ${qty}× Water Bottle (₹20/bottle added once served)`,
      {
        quantity: qty,
        note: waterTempNote,
      }
    );
    setWaterModalOpen(false);
  };

  // Suggestions shown inside the Order Drawer so customer can even add more items without closing the modal
  const quickSuggestions = useMemo(
    () =>
      menuItems
        .filter((m) => m.inStock && !itemQtyMap[m.id])
        .slice(0, 4),
    [menuItems, itemQtyMap]
  );

  return (
    <div>
      {/* HERO SECTION WITH PRE-FILLED SCANNED TABLE DETAILS */}
      <header className="hero-section">
        <div
          className="hero-bg-image"
          style={{ backgroundImage: `url('${restaurant.heroImage || '/images/hero-bg.jpg'}')` }}
        />
        <div className="hero-overlay" />

        <div className="hero-inner">
          <div className="table-pill-row">
            <div className="table-glass-pill">
              <ShieldCheck size={16} color="#4ade80" />
              <span>
                QR Auto-Filled: <strong>{currentTableObj.label}</strong> ({currentTableObj.code})
              </span>
            </div>

            <div className="hours-pill">
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: activeOrder ? '#4ade80' : 'var(--gold-primary)',
                  display: 'inline-block',
                }}
              />
              <span>
                {activeOrder
                  ? `Active Order #${activeOrder.orderNumber} · Open Until Payment`
                  : `${currentTableObj.seats} Seats · Select Multiple Dishes Below`}
              </span>
            </div>

            {restaurant.serviceHours && (
              <div className="hours-pill">
                <Clock size={14} color="var(--gold-primary)" />
                <span>{restaurant.serviceHours}</span>
              </div>
            )}
          </div>

          <div>
            <p className="hero-eyebrow">{restaurant.subtitle || 'QR Table Self-Ordering'}</p>
            <h1 className="hero-title">{restaurant.name}</h1>
          </div>

          <p className="hero-tagline">{restaurant.tagline}</p>

          <div className="hero-actions">
            <a href="#menu-categories" className="btn-gold">
              <UtensilsCrossed size={17} />
              <span>
                {activeOrder
                  ? `Add More Dishes to Order #${activeOrder.orderNumber}`
                  : 'Select Dishes from Menu'}
              </span>
            </a>

            {activeOrder && (
              <button
                type="button"
                className="btn-glass"
                style={{
                  borderColor: 'var(--gold-primary)',
                  background: 'rgba(216, 164, 103, 0.2)',
                  color: 'var(--gold-light)',
                }}
                onClick={() => setBillModalOpen(true)}
              >
                <Receipt size={15} color="var(--gold-light)" />
                <span>
                  Pay Final Bill ({formatINR(activeOrder.total, currency)})
                </span>
              </button>
            )}

            <button
              type="button"
              className="btn-glass"
              onClick={() => {
                setWaterBottleQty(1);
                setWaterModalOpen(true);
              }}
            >
              <GlassWater size={15} color="var(--gold-primary)" />
              <span>Request Water (₹20)</span>
            </button>

            <button
              type="button"
              className="btn-glass"
              onClick={() => handleServiceAction('waiter', 'Table assistance request')}
            >
              <BellRing size={15} color="var(--gold-primary)" />
              <span>Call Server</span>
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main id="digital-menu" className="container">
        {/* PAYMENT COMPLETED RECEIPT BANNER */}
        {lastPaidReceipt && !activeOrder && (
          <section
            className="tracker-card"
            style={{ borderColor: 'rgba(34, 197, 94, 0.45)', marginBottom: 28 }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: '#4ade80',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.1em',
                  }}
                >
                  Payment Completed · Table Session Closed ✓
                </span>
                <h3
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: '1.55rem',
                    marginTop: 4,
                  }}
                >
                  Thank you! Order #{lastPaidReceipt.orderNumber} (
                  {formatINR(lastPaidReceipt.total, currency)}) is Paid.
                </h3>
              </div>
              <button
                type="button"
                className="btn-glass"
                onClick={() => setLastPaidReceipt(null)}
              >
                Dismiss
              </button>
            </div>
          </section>
        )}

        {/* ACTIVE TABLE RUNNING ORDER (STAYS ACTIVE UNTIL PAYMENT IS DONE!) */}
        {activeOrder && (
          <section className="tracker-card">
            <div className="tracker-header">
              <div>
                <span
                  style={{
                    fontSize: '0.74rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.11em',
                    color: '#4ade80',
                    fontWeight: 700,
                  }}
                >
                  ● Active Order on {currentTableObj.label} (Open Until Payment — Add More Dishes Anytime)
                </span>
                <h3
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: '1.65rem',
                    color: 'var(--text-ivory)',
                    marginTop: 2,
                  }}
                >
                  Order #{activeOrder.orderNumber}
                  {activeOrder.guestName ? ` · ${activeOrder.guestName}` : ''}{' '}
                  <span style={{ fontSize: '0.98rem', color: 'var(--gold-light)' }}>
                    ({activeOrder.items.reduce((n, i) => n + i.quantity, 0)} Items Ordered · Running
                    Bill {formatINR(activeOrder.total, currency)})
                  </span>
                </h3>

                  {/* WAITER BRINGING THIS ORDER & SEATED MEMBERS */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 8,
                      marginTop: 8,
                    }}
                  >
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 14px',
                        borderRadius: 'var(--radius-pill)',
                        background: 'rgba(216, 164, 103, 0.14)',
                        border: '1px solid var(--border-strong)',
                        fontSize: '0.83rem',
                        color: 'var(--gold-light)',
                      }}
                    >
                      <UserCheck size={15} color="#4ade80" />
                      <span>
                        Waiter Bringing Your Order:{' '}
                        <strong style={{ color: 'var(--text-ivory)' }}>
                          {activeOrder.waiterName || 'Assigned Table Server'}
                        </strong>
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 13px',
                        borderRadius: 'var(--radius-pill)',
                        background: 'rgba(34, 197, 94, 0.12)',
                        border: '1px solid rgba(34, 197, 94, 0.3)',
                        fontSize: '0.8rem',
                        color: '#4ade80',
                        fontWeight: 600,
                      }}
                    >
                      <Users size={14} />
                      <span>
                        {activeOrder.memberCount || 1}{' '}
                        {(activeOrder.memberCount || 1) === 1 ? 'Member' : 'Members'} Seated
                        {activeOrder.guestPhone ? ` · ${activeOrder.guestPhone}` : ''}
                      </span>
                    </div>
                  </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <a
                  href="#menu-categories"
                  className="btn-glass"
                  style={{ textDecoration: 'none', padding: '10px 16px' }}
                >
                  <PlusCircle size={15} color="var(--gold-primary)" />
                  <span>+ Add More Dishes to This Order</span>
                </a>
                <button
                  type="button"
                  className="btn-gold"
                  style={{ padding: '10px 20px' }}
                  onClick={() => setBillModalOpen(true)}
                >
                  <Receipt size={16} />
                  <span>Finish &amp; Pay Bill · {formatINR(activeOrder.total, currency)}</span>
                </button>
              </div>
            </div>

            {/* VISIBLE 4-STAGE LIVE ORDER PHASE STEPPER (PENDING -> PROCESSING -> READY -> SERVED) */}
            {(() => {
              const overallPhaseIdx = Math.max(
                0,
                ORDER_PHASES.findIndex((p) => p.key === (activeOrder.status || 'received'))
              );
              return (
                <div style={{ marginBottom: 16 }}>
                  <div
                    style={{
                      fontSize: '0.73rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.1em',
                      color: 'var(--text-muted)',
                      fontWeight: 700,
                      marginBottom: 8,
                    }}
                  >
                    Live Order Phase
                  </div>
                  <div className="tracker-steps">
                    {ORDER_PHASES.map((phase, idx) => {
                      const isDone = idx < overallPhaseIdx || activeOrder.status === 'served';
                      const isCurrent = idx === overallPhaseIdx && activeOrder.status !== 'served';
                      return (
                        <div
                          key={phase.key}
                          className={`tracker-step ${isDone ? 'done' : ''} ${
                            isCurrent ? 'current' : ''
                          }`}
                        >
                          {isDone ? (
                            <CheckCircle2 size={17} color="#4ade80" />
                          ) : phase.key === 'preparing' ? (
                            <Flame
                              size={17}
                              color={isCurrent ? 'var(--gold-light)' : 'var(--text-dim)'}
                            />
                          ) : phase.key === 'ready' ? (
                            <PackageCheck
                              size={17}
                              color={isCurrent ? 'var(--gold-light)' : 'var(--text-dim)'}
                            />
                          ) : (
                            <ChefHat
                              size={17}
                              color={isCurrent ? 'var(--gold-light)' : 'var(--text-dim)'}
                            />
                          )}
                          <div>
                            <div style={{ fontWeight: 700, lineHeight: 1.2 }}>{phase.label}</div>
                            <div style={{ fontSize: '0.68rem', opacity: 0.8 }}>{phase.sub}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* ALL ROUNDS IN THIS SAME ORDER + WAITER & PHASE + 1-TAP "+1 REPEAT" BUTTON */}
            <div style={{ display: 'grid', gap: 10 }}>
              {(activeOrder.rounds || []).map((rnd) => (
                <div
                  key={rnd.id}
                  style={{
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'rgba(0, 0, 0, 0.28)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: 'var(--gold-primary)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                      }}
                    >
                      Batch {rnd.roundNumber} · KOT #{rnd.kotNumber} · Waiter:{' '}
                      <strong style={{ color: 'var(--text-ivory)' }}>
                        {rnd.waiterName || activeOrder.waiterName || 'Assigned Server'}
                      </strong>
                    </span>
                    <span
                      className="popular-tag"
                      style={{
                        padding: '4px 10px',
                        background:
                          rnd.status === 'served'
                            ? 'rgba(34, 197, 94, 0.16)'
                            : rnd.status === 'ready'
                            ? 'rgba(59, 130, 246, 0.2)'
                            : 'rgba(216, 164, 103, 0.18)',
                        color:
                          rnd.status === 'served'
                            ? '#4ade80'
                            : rnd.status === 'ready'
                            ? '#93c5fd'
                            : 'var(--gold-light)',
                      }}
                    >
                      Phase: {ROUND_STATUS_LABELS[rnd.status] || rnd.status}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {rnd.items.map((it, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 'var(--radius-pill)',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border-subtle)',
                          fontSize: '0.84rem',
                        }}
                      >
                        <span>
                          <strong>{it.quantity}×</strong> {it.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRepeatOrderedItem(it)}
                          style={{
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: 'rgba(216, 164, 103, 0.18)',
                            color: 'var(--gold-light)',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                          }}
                          title="Order +1 more of this dish"
                        >
                          +1 More
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* STICKY SEARCH, DIETARY & CATEGORY BAR */}
        <div id="menu-categories" className="menu-toolbar">
          <div className="search-filter-row">
            <div className="search-box">
              <Search size={17} color="var(--gold-primary)" />
              <input
                type="text"
                placeholder="Search dishes — tap + Add on as many items as you like..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery('')}>
                  <X size={15} color="var(--text-muted)" />
                </button>
              )}
            </div>

            {['all', 'popular', 'Veg', 'Non-Veg'].map((filter) => (
              <button
                key={filter}
                type="button"
                className={`filter-chip ${dietFilter === filter ? 'active' : ''}`}
                onClick={() => setDietFilter(filter)}
              >
                {filter === 'all'
                  ? 'All'
                  : filter === 'popular'
                  ? "Chef's Picks"
                  : filter}
              </button>
            ))}
          </div>

          <div className="category-scroll">
            <button
              type="button"
              className={`cat-pill ${selectedCategory === 'all' ? 'active' : ''}`}
              onClick={() => setSelectedCategory('all')}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`cat-pill ${selectedCategory === cat.id ? 'active' : ''}`}
                onClick={() => setSelectedCategory(cat.id)}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* DISH CARDS WITH DIRECT 1-TAP MULTI-ITEM STEPPER */}
        {groupedCategories.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '60px 20px',
              color: 'var(--text-muted)',
            }}
          >
            <p style={{ fontSize: '1.1rem' }}>No dishes match your filter.</p>
          </div>
        ) : (
          groupedCategories.map((cat) => (
            <section key={cat.id} className="category-section">
              <h2 className="category-heading">{cat.name}</h2>
              <div className="menu-grid">
                {cat.items.map((dish) => {
                  const qtyInCart = itemQtyMap[dish.id] || 0;
                  return (
                    <article
                      key={dish.id}
                      className={`dish-card ${!dish.inStock ? 'out-of-stock' : ''} ${
                        qtyInCart > 0 ? 'in-cart' : ''
                      }`}
                    >
                      {dish.image && (
                        <div className="dish-image-wrap">
                          <img src={dish.image} alt={dish.name} loading="lazy" />
                        </div>
                      )}

                      <div className="dish-body">
                        <div className="dish-meta-top">
                          <span
                            className={`diet-badge ${
                              dish.dietary === 'Veg' ? 'veg' : 'nonveg'
                            }`}
                          >
                            ● {dish.dietary}
                          </span>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            {qtyInCart > 0 && (
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  color: '#4ade80',
                                  background: 'rgba(34, 197, 94, 0.14)',
                                  padding: '3px 8px',
                                  borderRadius: '999px',
                                }}
                              >
                                {qtyInCart} in selection
                              </span>
                            )}
                            {dish.popular && (
                              <span className="popular-tag">
                                <Sparkles
                                  size={11}
                                  style={{ display: 'inline', marginRight: 4 }}
                                />
                                Bestseller
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="dish-title-row">
                          <h3 className="dish-name">{dish.name}</h3>
                          <span className="dish-price">
                            {formatINR(dish.price, currency)}
                          </span>
                        </div>

                        <p className="dish-desc">{dish.description}</p>

                        <div className="dish-footer">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="prep-time">
                              <Clock size={13} />
                              {dish.prepTime || '15 min'}
                            </span>
                            {dish.inStock && (
                              <button
                                type="button"
                                className="customize-btn-inline"
                                onClick={() => openCustomizeModal(dish)}
                              >
                                <SlidersHorizontal
                                  size={11}
                                  style={{ display: 'inline', marginRight: 3 }}
                                />
                                {dish.addons?.length > 0 ? 'Customize' : 'Add Note'}
                              </button>
                            )}
                          </div>

                          {/* DIRECT 1-TAP ADD OR [- QTY +] STEPPER RIGHT ON CARD */}
                          {!dish.inStock ? (
                            <button type="button" className="btn-add-dish" disabled>
                              <span>Unavailable</span>
                            </button>
                          ) : qtyInCart > 0 ? (
                            <div className="card-stepper">
                              <button
                                type="button"
                                className="card-stepper-btn"
                                aria-label={`Decrease ${dish.name}`}
                                onClick={() => handleQuickDecrementDish(dish)}
                              >
                                <Minus size={14} />
                              </button>
                              <span style={{ minWidth: 16, textAlign: 'center' }}>
                                {qtyInCart}
                              </span>
                              <button
                                type="button"
                                className="card-stepper-btn"
                                aria-label={`Increase ${dish.name}`}
                                onClick={() => handleQuickIncrementDish(dish)}
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn-add-dish"
                              onClick={() => handleQuickIncrementDish(dish)}
                            >
                              <Plus size={15} />
                              <span>Add</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </main>

      {/* FLOATING MULTI-ITEM ORDER BAR */}
      {cartTotals.count > 0 && (
        <div className="floating-cart-wrap">
          <button
            type="button"
            className="floating-cart-btn"
            onClick={() => setCartOpen(true)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <ShoppingBag size={19} />
              <span>
                {cartTotals.count} {cartTotals.count === 1 ? 'Item' : 'Items'} Selected (
                {cart.length} {cart.length === 1 ? 'Dish' : 'Dishes'})
              </span>
            </span>
            <span>
              {activeOrder
                ? `Add to Order #${activeOrder.orderNumber} · ${formatINR(cartTotals.subtotal, currency)} →`
                : `View & Place Order · ${formatINR(cartTotals.subtotal, currency)} →`}
            </span>
          </button>
        </div>
      )}

      {/* OPTIONAL DISH CUSTOMIZATION MODAL */}
      {activeDish && (
        <div className="modal-backdrop" onClick={() => setActiveDish(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span
                  className={`diet-badge ${
                    activeDish.dietary === 'Veg' ? 'veg' : 'nonveg'
                  }`}
                >
                  ● {activeDish.dietary}
                </span>
                <h3 className="modal-title" style={{ marginTop: 6 }}>
                  {activeDish.name}
                </h3>
              </div>
              <button
                type="button"
                className="icon-close"
                onClick={() => setActiveDish(null)}
              >
                <X size={18} />
              </button>
            </div>

            <p className="dish-desc" style={{ marginBottom: 18 }}>
              {activeDish.description}
            </p>

            {activeDish.addons && activeDish.addons.length > 0 && (
              <div style={{ marginBottom: 18 }}>
                <p
                  style={{
                    fontSize: '0.8rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: 'var(--gold-primary)',
                    fontWeight: 700,
                    marginBottom: 10,
                  }}
                >
                  Select Add-ons / Preferences
                </p>
                {activeDish.addons.map((addon) => {
                  const isSelected = selectedAddons.some((a) => a.name === addon.name);
                  return (
                    <div
                      key={addon.name}
                      className={`addon-option ${isSelected ? 'selected' : ''}`}
                      onClick={() => toggleAddon(addon)}
                    >
                      <span style={{ fontSize: '0.9rem' }}>{addon.name}</span>
                      <span style={{ color: 'var(--gold-light)', fontWeight: 600 }}>
                        {addon.price > 0
                          ? `+${formatINR(addon.price, currency)}`
                          : 'Included'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                }}
              >
                Cooking instructions (optional)
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g., Less spicy, Jain prep, no garlic..."
                value={dishNote}
                onChange={(e) => setDishNote(e.target.value)}
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
              }}
            >
              <div className="qty-control">
                <button
                  type="button"
                  className="qty-btn"
                  onClick={() => setDishQty((q) => Math.max(1, q - 1))}
                >
                  <Minus size={14} />
                </button>
                <span style={{ fontWeight: 700, minWidth: 20, textAlign: 'center' }}>
                  {dishQty}
                </span>
                <button
                  type="button"
                  className="qty-btn"
                  onClick={() => setDishQty((q) => q + 1)}
                >
                  <Plus size={14} />
                </button>
              </div>

              <button
                type="button"
                className="btn-gold"
                style={{ flex: 1 }}
                onClick={handleConfirmCustomizedDish}
              >
                <span>
                  Add Item to Selection ·{' '}
                  {formatINR(
                    (Number(activeDish.price) +
                      selectedAddons.reduce((s, a) => s + Number(a.price || 0), 0)) *
                      dishQty,
                    currency
                  )}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MULTI-ITEM ORDER DRAWER WITH PRE-FILLED TABLE NUMBER & "+ ADD MORE ITEMS" */}
      {cartOpen && (
        <div className="modal-backdrop" onClick={() => setCartOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.1em',
                    color: 'var(--gold-primary)',
                    fontWeight: 700,
                  }}
                >
                  {activeOrder
                    ? `Adding Items to Active Order #${activeOrder.orderNumber}`
                    : `Your Table Order (${cartTotals.count} Items)`}
                </span>
                <h3 className="modal-title">Review Selected Items</h3>
              </div>
              <button
                type="button"
                className="icon-close"
                onClick={() => setCartOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSendDishesToKitchen}>
              {/* AUTO-FILLED READ-ONLY FIELDS FROM SCANNED QR CODE */}
              <div
                style={{
                  padding: '11px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'rgba(216, 164, 103, 0.1)',
                  border: '1px solid var(--border-strong)',
                  marginBottom: 14,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Auto-Filled from QR
                  </div>
                  <div style={{ fontWeight: 700, color: 'var(--gold-light)', fontSize: '0.92rem' }}>
                    {currentTableObj.label} ({currentTableObj.code})
                  </div>
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.74rem',
                    color: '#4ade80',
                    fontWeight: 700,
                  }}
                >
                  <Lock size={12} /> Table Verified
                </span>
              </div>

              {/* ALL SELECTED ITEMS IN THIS ORDER */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                {cart.map((item) => {
                  const unitPrice =
                    item.price +
                    (item.selectedAddons || []).reduce(
                      (s, a) => s + Number(a.price || 0),
                      0
                    );
                  return (
                    <div
                      key={item.cartItemId}
                      style={{
                        padding: 12,
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-ivory)' }}>
                          {item.name}
                        </div>
                        {item.selectedAddons?.length > 0 && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--gold-light)' }}>
                            + {item.selectedAddons.map((a) => a.name).join(', ')}
                          </div>
                        )}
                        {item.note && (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            Note: “{item.note}”
                          </div>
                        )}
                        <div
                          style={{
                            fontSize: '0.84rem',
                            color: 'var(--gold-light)',
                            marginTop: 3,
                            fontWeight: 600,
                          }}
                        >
                          {formatINR(unitPrice * item.quantity, currency)}
                        </div>
                      </div>

                      <div className="qty-control">
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => updateCartQty(item.cartItemId, -1)}
                        >
                          {item.quantity === 1 ? <Trash2 size={13} /> : <Minus size={13} />}
                        </button>
                        <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => updateCartQty(item.cartItemId, 1)}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* "+ ADD MORE ITEMS" BUTTON + QUICK-ADD CHIPS RIGHT INSIDE ORDER MODAL */}
              <div style={{ marginBottom: 16 }}>
                <button
                  type="button"
                  className="btn-glass"
                  style={{
                    width: '100%',
                    borderStyle: 'dashed',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--gold-light)',
                    marginBottom: quickSuggestions.length > 0 ? 10 : 0,
                  }}
                  onClick={() => setCartOpen(false)}
                >
                  <PlusCircle size={16} color="var(--gold-primary)" />
                  <span>+ Browse Menu to Add More Items to This Order</span>
                </button>

                {quickSuggestions.length > 0 && (
                  <div>
                    <div
                      style={{
                        fontSize: '0.73rem',
                        color: 'var(--text-muted)',
                        marginBottom: 6,
                      }}
                    >
                      Quick-add more items to this order:
                    </div>
                    <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
                      {quickSuggestions.map((sug) => (
                        <button
                          key={sug.id}
                          type="button"
                          onClick={() => handleQuickIncrementDish(sug)}
                          style={{
                            whiteSpace: 'nowrap',
                            padding: '6px 11px',
                            borderRadius: 'var(--radius-pill)',
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border-subtle)',
                            fontSize: '0.76rem',
                            color: 'var(--text-ivory)',
                          }}
                        >
                          + {sug.name} ({formatINR(sug.price, currency)})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* GUEST DETAILS: NAME, MOBILE NUMBER & HOW MANY MEMBERS SEATED */}
              <div
                style={{
                  display: 'grid',
                  gap: 12,
                  marginBottom: 16,
                  padding: '14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                    gap: 10,
                  }}
                >
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        color: 'var(--gold-light)',
                        marginBottom: 5,
                      }}
                    >
                      Customer Name <span style={{ color: '#f87171' }}>*</span>
                    </label>
                    <input
                      ref={nameInputRef}
                      type="text"
                      required
                      className="form-input"
                      placeholder="Enter your full name *"
                      value={guestName}
                      onChange={(e) => {
                        setGuestName(e.target.value);
                        if (formError) setFormError('');
                      }}
                    />
                  </div>

                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        color: 'var(--gold-light)',
                        marginBottom: 5,
                      }}
                    >
                      Mobile Number <span style={{ color: '#f87171' }}>*</span>
                    </label>
                    <input
                      ref={phoneInputRef}
                      type="tel"
                      required
                      className="form-input"
                      placeholder="10-digit mobile number *"
                      value={guestPhone}
                      onChange={(e) => {
                        setGuestPhone(e.target.value);
                        if (formError) setFormError('');
                      }}
                    />
                  </div>
                </div>

                {/* HOW MANY MEMBERS SEATED AT THIS TABLE */}
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 7,
                    }}
                  >
                    <label
                      style={{
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        color: 'var(--gold-light)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Users size={14} /> How Many Members at Table?{' '}
                      <span style={{ color: '#f87171' }}>*</span>
                    </label>
                    <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                      Table Capacity: {currentTableObj.seats || 4} Seats
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    {Array.from(
                      { length: Math.max(Number(currentTableObj.seats || 4), 6) },
                      (_, idx) => idx + 1
                    ).map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setMemberCount(num)}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          fontWeight: 700,
                          fontSize: '0.86rem',
                          border:
                            Number(memberCount) === num
                              ? '2px solid #4ade80'
                              : '1px solid var(--border-subtle)',
                          background:
                            Number(memberCount) === num
                              ? 'rgba(34, 197, 94, 0.2)'
                              : 'var(--bg-espresso)',
                          color:
                            Number(memberCount) === num
                              ? '#4ade80'
                              : 'var(--text-ivory)',
                        }}
                      >
                        {num}
                      </button>
                    ))}

                    <div className="qty-control" style={{ marginLeft: 'auto' }}>
                      <button
                        type="button"
                        className="qty-btn"
                        onClick={() =>
                          setMemberCount((m) => Math.max(1, Number(m || 1) - 1))
                        }
                      >
                        <Minus size={13} />
                      </button>
                      <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                        {memberCount} {Number(memberCount) === 1 ? 'Member' : 'Members'}
                      </span>
                      <button
                        type="button"
                        className="qty-btn"
                        onClick={() => setMemberCount((m) => Number(m || 1) + 1)}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                </div>

                {formError && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      color: '#f87171',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                    }}
                  >
                    <AlertCircle size={14} />
                    <span>{formError}</span>
                  </div>
                )}

                <input
                  type="text"
                  className="form-input"
                  placeholder="Special note for kitchen (e.g., Less spicy, serve hot)"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                />
              </div>

              {/* RUNNING BILL SUMMARY */}
              <div
                style={{
                  padding: '13px 16px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  marginBottom: 16,
                  display: 'grid',
                  gap: 6,
                  fontSize: '0.85rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>
                    Selected Items ({cartTotals.count}) + 5% GST
                  </span>
                  <strong>{formatINR(cartTotals.total, currency)}</strong>
                </div>

                {activeOrder && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>
                        Already Ordered in Order #{activeOrder.orderNumber}
                      </span>
                      <span>{formatINR(activeOrder.total, currency)}</span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        paddingTop: 6,
                        borderTop: '1px solid rgba(255,255,255,0.08)',
                        color: 'var(--gold-light)',
                        fontWeight: 700,
                        fontSize: '0.98rem',
                      }}
                    >
                      <span>Combined Order #{activeOrder.orderNumber} Total</span>
                      <span>
                        {formatINR(activeOrder.total + cartTotals.total, currency)}
                      </span>
                    </div>
                  </>
                )}

                <p style={{ fontSize: '0.76rem', color: '#4ade80', marginTop: 4 }}>
                  ✓ Your order stays active until payment — you can keep adding more dishes anytime!
                </p>
              </div>

              <button
                type="submit"
                className="btn-gold"
                style={{ width: '100%', padding: '15px' }}
                disabled={submitting}
              >
                <ChefHat size={18} />
                <span>
                  {submitting
                    ? 'Sending Items to Kitchen...'
                    : activeOrder
                    ? `Add ${cartTotals.count} ${
                        cartTotals.count === 1 ? 'Item' : 'Items'
                      } to Active Order #${activeOrder.orderNumber} (${formatINR(
                        cartTotals.total,
                        currency
                      )})`
                    : `Place Order (${cartTotals.count} ${
                        cartTotals.count === 1 ? 'Item' : 'Items'
                      } · ${formatINR(cartTotals.total, currency)})`}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* WATER BOTTLE REQUEST MODAL (₹20/BOTTLE ADDED TO BILL WHEN RESOLVED) */}
      {waterModalOpen && (
        <div className="modal-backdrop" onClick={() => setWaterModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.1em',
                    color: 'var(--gold-primary)',
                    fontWeight: 700,
                  }}
                >
                  {currentTableObj.label} · Table Water Service
                </span>
                <h3 className="modal-title">Request Water Bottle (₹20 / Bottle)</h3>
              </div>
              <button
                type="button"
                className="icon-close"
                onClick={() => setWaterModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginBottom: 16 }}>
              Select how many 1L packaged water bottles you need.{' '}
              <strong style={{ color: 'var(--gold-light)' }}>₹20 per bottle</strong> will be
              automatically added to your table bill once delivered by your waiter.
            </p>

            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--gold-light)', marginBottom: 8 }}>
                Number of Bottles
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {[1, 2, 3, 4].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setWaterBottleQty(num)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 'var(--radius-pill)',
                      fontWeight: 700,
                      border:
                        waterBottleQty === num
                          ? '2px solid var(--gold-primary)'
                          : '1px solid var(--border-subtle)',
                      background:
                        waterBottleQty === num
                          ? 'rgba(216, 164, 103, 0.2)'
                          : 'var(--bg-card)',
                      color:
                        waterBottleQty === num ? 'var(--gold-light)' : 'var(--text-ivory)',
                    }}
                  >
                    {num} {num === 1 ? 'Bottle' : 'Bottles'} (₹{num * 20})
                  </button>
                ))}

                <div className="qty-control" style={{ marginLeft: 'auto' }}>
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={() => setWaterBottleQty((q) => Math.max(1, q - 1))}
                  >
                    <Minus size={13} />
                  </button>
                  <span style={{ fontWeight: 700 }}>{waterBottleQty}</span>
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={() => setWaterBottleQty((q) => q + 1)}
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
              {['Room Temperature', 'Chilled'].map((pref) => (
                <button
                  key={pref}
                  type="button"
                  className={`filter-chip ${waterTempNote === pref ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setWaterTempNote(pref)}
                >
                  {pref}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn-gold"
              style={{ width: '100%', padding: 14 }}
              disabled={requestBusy}
              onClick={handleConfirmWaterRequest}
            >
              <GlassWater size={17} />
              <span>
                {requestBusy
                  ? 'Sending Water Request...'
                  : `Request ${waterBottleQty}× Water Bottle (₹${waterBottleQty * 20} on Delivery)`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* FINAL COMBINED RUNNING BILL & PAYMENT MODAL */}
      {billModalOpen && activeOrder && (
        <div className="modal-backdrop" onClick={() => setBillModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.1em',
                    color: 'var(--gold-primary)',
                    fontWeight: 700,
                  }}
                >
                  {currentTableObj.label} · Order #{activeOrder.orderNumber}
                </span>
                <h3 className="modal-title">Settle Final Bill &amp; Close Order</h3>
              </div>
              <button
                type="button"
                className="icon-close"
                onClick={() => setBillModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gap: 10,
                marginBottom: 16,
                maxHeight: 220,
                overflowY: 'auto',
              }}
            >
              {(activeOrder.rounds || []).map((rnd) => (
                <div
                  key={rnd.id}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: 'var(--gold-primary)',
                      marginBottom: 6,
                    }}
                  >
                    Batch {rnd.roundNumber} (KOT #{rnd.kotNumber})
                  </div>
                  {rnd.items.map((it, idx) => {
                    const lineTotal =
                      (Number(it.price) +
                        (it.selectedAddons || []).reduce(
                          (s, a) => s + Number(a.price || 0),
                          0
                        )) *
                      it.quantity;
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.86rem',
                          color: 'var(--text-ivory)',
                          marginBottom: 4,
                        }}
                      >
                        <span>
                          {it.quantity}× {it.name}
                        </span>
                        <span>{formatINR(lineTotal, currency)}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div
              style={{
                padding: '13px 16px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                marginBottom: 16,
                display: 'grid',
                gap: 5,
                fontSize: '0.86rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Combined Item Subtotal</span>
                <span>{formatINR(activeOrder.subtotal, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>CGST (2.5%)</span>
                <span>{formatINR(activeOrder.cgst, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>SGST (2.5%)</span>
                <span>{formatINR(activeOrder.sgst, currency)}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  paddingTop: 8,
                  marginTop: 4,
                  borderTop: '1px solid rgba(255,255,255,0.08)',
                  fontSize: '1.12rem',
                  fontWeight: 700,
                  color: 'var(--gold-light)',
                }}
              >
                <span>Total Payable</span>
                <span>{formatINR(activeOrder.total, currency)}</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              <button
                type="button"
                className={`filter-chip ${payMethod === 'upi_instant' ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setPayMethod('upi_instant')}
              >
                <Smartphone size={14} style={{ display: 'inline', marginRight: 5 }} />
                UPI QR / GPay / PhonePe
              </button>
              <button
                type="button"
                className={`filter-chip ${payMethod === 'card_online' ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setPayMethod('card_online')}
              >
                <CreditCard size={14} style={{ display: 'inline', marginRight: 5 }} />
                Card / NetBanking
              </button>
            </div>

            {payMethod === 'upi_instant' && upiQrUrl && (
              <div style={{ textAlign: 'center', marginBottom: 14 }}>
                <div className="qr-frame" style={{ padding: 10 }}>
                  <img
                    src={upiQrUrl}
                    alt="UPI Payment QR"
                    style={{ width: 164, height: 164, display: 'block' }}
                  />
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  Scan with any UPI app · <strong>{restaurant.upiId || 'aureliadining@upi'}</strong>
                </div>
              </div>
            )}

            <button
              type="button"
              className="btn-gold"
              style={{ width: '100%', padding: 15 }}
              disabled={settlingBill}
              onClick={handleCompletePayment}
            >
              <CheckCircle2 size={18} />
              <span>
                {settlingBill
                  ? 'Completing Payment...'
                  : `Confirm Payment of ${formatINR(activeOrder.total, currency)} & Close Table Order`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
