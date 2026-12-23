import fs from 'node:fs';
import path from 'node:path';
import { initialState } from '../src/data/initialData.js';

const DB_PATH = path.resolve(process.cwd(), 'server', 'db.json');

function pickDefaultWaiter(tableNumber, waiters = initialState.waiters) {
  if (!Array.isArray(waiters) || waiters.length === 0) return 'Aarav Sharma';
  const idx = Math.max(0, (Number(tableNumber) || 1) - 1) % waiters.length;
  return waiters[idx];
}

function loadDb() {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw);

      if (parsed && parsed.restaurant?.currency === '₹') {
        let changed = false;

        // Ensure waiters list exists
        if (!Array.isArray(parsed.waiters) || parsed.waiters.length === 0) {
          parsed.waiters = [...initialState.waiters];
          changed = true;
        }

        // Ensure Water Bottle item exists in menuItems
        const waterItem = initialState.menuItems.find((m) => m.id === 'item-11');
        if (
          waterItem &&
          Array.isArray(parsed.menuItems) &&
          !parsed.menuItems.some(
            (m) => m.id === 'item-11' || m.name.toLowerCase().includes('water bottle')
          )
        ) {
          parsed.menuItems.push(structuredClone(waterItem));
          changed = true;
        }

        // Backfill waiterName on any existing orders & rounds
        if (Array.isArray(parsed.orders)) {
          for (const ord of parsed.orders) {
            if (!ord.waiterName) {
              ord.waiterName = pickDefaultWaiter(ord.tableNumber, parsed.waiters);
              changed = true;
            }
            if (Array.isArray(ord.rounds)) {
              for (const rnd of ord.rounds) {
                if (!rnd.waiterName) {
                  rnd.waiterName = ord.waiterName;
                  changed = true;
                }
              }
            }
          }
        }

        if (parsed.schemaVersion !== initialState.schemaVersion) {
          parsed.schemaVersion = initialState.schemaVersion;
          changed = true;
        }

        if (changed) saveDb(parsed);
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read db.json, resetting to initial state:', err);
  }
  const fresh = structuredClone(initialState);
  saveDb(fresh);
  return fresh;
}

function saveDb(state) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.end(JSON.stringify(payload));
}

function computeTotals(items, taxRate = 0.05) {
  const subtotal = items.reduce((sum, item) => {
    const addonsTotal = (item.selectedAddons || []).reduce(
      (a, ad) => a + Number(ad.price || 0),
      0
    );
    return sum + (Number(item.price) + addonsTotal) * Number(item.quantity || 1);
  }, 0);
  const cgst = Math.round(subtotal * (taxRate / 2));
  const sgst = Math.round(subtotal * (taxRate / 2));
  const tax = cgst + sgst;
  const total = Math.round(subtotal + tax);
  return {
    subtotal: Math.round(subtotal),
    cgst,
    sgst,
    tax,
    total,
  };
}

function deriveOverallStatus(rounds) {
  if (!rounds || rounds.length === 0) return 'received';
  if (rounds.some((r) => r.status === 'received')) return 'received';
  if (rounds.some((r) => r.status === 'preparing')) return 'preparing';
  if (rounds.some((r) => r.status === 'ready')) return 'ready';
  return 'served';
}

export function restaurantApiPlugin() {
  const clients = new Set();
  let state = loadDb();

  function broadcast(eventType = 'state_updated') {
    const message = `data: ${JSON.stringify({ type: eventType, timestamp: Date.now(), state })}\n\n`;
    for (const client of clients) {
      try {
        client.write(message);
      } catch {
        clients.delete(client);
      }
    }
  }

  const attachMiddleware = (middlewares) => {
    middlewares.use(async (req, res, next) => {
      if (!req.url || !req.url.startsWith('/api/')) {
        return next();
      }

      const urlObj = new URL(req.url, 'http://localhost');
      const pathname = urlObj.pathname;
      const method = req.method || 'GET';

      try {
        // SSE stream for instant real-time updates
        if (method === 'GET' && pathname === '/api/events') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });
          res.write(`data: ${JSON.stringify({ type: 'connected', state })}\n\n`);
          clients.add(res);
          req.on('close', () => {
            clients.delete(res);
          });
          return;
        }

        // Full restaurant state
        if (method === 'GET' && pathname === '/api/state') {
          return sendJson(res, 200, state);
        }

        // Update restaurant profile / waiter roster
        if (method === 'PATCH' && pathname === '/api/restaurant') {
          const body = await readJsonBody(req);
          if (Array.isArray(body.waiters)) {
            state.waiters = body.waiters;
            delete body.waiters;
          }
          state.restaurant = { ...state.restaurant, ...body };
          saveDb(state);
          broadcast('restaurant_updated');
          return sendJson(res, 200, state.restaurant);
        }

        // Place new order OR add another round of dishes to the table's active unpaid order
        if (method === 'POST' && pathname === '/api/orders') {
          const body = await readJsonBody(req);
          const {
            tableNumber,
            tableCode,
            guestName,
            guestPhone,
            items,
            notes,
          } = body;

          if (!tableNumber) {
            return sendJson(res, 400, { error: 'Table QR code is required to place an order.' });
          }
          if (!items || !Array.isArray(items) || items.length === 0) {
            return sendJson(res, 400, { error: 'Please select at least one dish.' });
          }

          // Check if this table already has an ACTIVE UNPAID order session
          const existingOrder = state.orders.find(
            (o) =>
              String(o.tableNumber) === String(tableNumber) &&
              o.paymentStatus !== 'paid' &&
              o.status !== 'completed' &&
              o.status !== 'cancelled'
          );

          const resolvedGuestName = guestName?.trim() || existingOrder?.guestName || '';
          if (!resolvedGuestName) {
            return sendJson(res, 400, {
              error: 'Please enter your name before confirming the order.',
            });
          }

          const tableMeta = state.tables.find((t) => String(t.number) === String(tableNumber));
          const resolvedTableCode =
            tableCode || tableMeta?.code || `TBL-${String(tableNumber).padStart(2, '0')}`;
          const resolvedTableLabel =
            tableMeta?.label || `Table ${String(tableNumber).padStart(2, '0')}`;
          const taxRate = Number(state.restaurant.taxRate ?? 0.05);
          const nowIso = new Date().toISOString();
          const assignedWaiter =
            existingOrder?.waiterName || pickDefaultWaiter(tableNumber, state.waiters);

          if (existingOrder) {
            const prevRounds =
              Array.isArray(existingOrder.rounds) && existingOrder.rounds.length > 0
                ? existingOrder.rounds
                : [
                    {
                      id: `rnd-init-${existingOrder.id}`,
                      roundNumber: 1,
                      kotNumber: `${existingOrder.orderNumber}-R1`,
                      items: existingOrder.items || [],
                      notes: existingOrder.notes || '',
                      status: existingOrder.status || 'received',
                      waiterName: assignedWaiter,
                      createdAt: existingOrder.createdAt || nowIso,
                    },
                  ];
            const nextRoundNum = prevRounds.length + 1;
            const roundItems = items.map((it) => ({
              ...it,
              roundNumber: nextRoundNum,
            }));
            const newRound = {
              id: `rnd-${Date.now()}`,
              roundNumber: nextRoundNum,
              kotNumber: `${existingOrder.orderNumber}-R${nextRoundNum}`,
              items: roundItems,
              notes: notes?.trim() || '',
              status: 'received',
              waiterName: assignedWaiter,
              createdAt: nowIso,
            };

            existingOrder.rounds = [...prevRounds, newRound];
            existingOrder.items = [...existingOrder.items, ...roundItems];
            existingOrder.guestName = resolvedGuestName;
            if (guestPhone?.trim()) existingOrder.guestPhone = guestPhone.trim();
            existingOrder.waiterName = assignedWaiter;

            const totals = computeTotals(existingOrder.items, taxRate);
            Object.assign(existingOrder, totals);
            existingOrder.status = deriveOverallStatus(existingOrder.rounds);
            existingOrder.updatedAt = nowIso;

            saveDb(state);
            broadcast('order_round_added');
            return sendJson(res, 200, existingOrder);
          }

          // Otherwise start a new Active Table Session (stays active until payment is done!)
          const orderNum = state.nextOrderNumber++;
          const round1Items = items.map((it) => ({ ...it, roundNumber: 1 }));
          const round1 = {
            id: `rnd-${Date.now()}`,
            roundNumber: 1,
            kotNumber: `${orderNum}-R1`,
            items: round1Items,
            notes: notes?.trim() || '',
            status: 'received',
            waiterName: assignedWaiter,
            createdAt: nowIso,
          };

          const totals = computeTotals(round1Items, taxRate);

          const newOrder = {
            id: `ord-${Date.now()}`,
            sessionId: `SES-T${String(tableNumber).padStart(2, '0')}-${orderNum}`,
            orderNumber: orderNum,
            tableNumber: String(tableNumber),
            tableCode: resolvedTableCode,
            tableLabel: resolvedTableLabel,
            tableSeats: tableMeta?.seats || 4,
            guestName: resolvedGuestName,
            guestPhone: guestPhone?.trim() || '',
            waiterName: assignedWaiter,
            items: round1Items,
            rounds: [round1],
            notes: notes?.trim() || '',
            paymentMethod: 'pending',
            paymentStatus: 'unpaid',
            status: 'received',
            ...totals,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

          state.orders.unshift(newOrder);
          saveDb(state);
          broadcast('order_created');
          return sendJson(res, 201, newOrder);
        }

        // Update round kitchen status, assigned waiter, OR complete final bill payment
        if (method === 'PATCH' && pathname.startsWith('/api/orders/')) {
          const orderId = pathname.replace('/api/orders/', '');
          const body = await readJsonBody(req);
          const order = state.orders.find((o) => o.id === orderId);
          if (!order) return sendJson(res, 404, { error: 'Order not found' });

          // Assign / update waiter bringing the order
          if (body.waiterName) {
            order.waiterName = body.waiterName.trim();
            if (body.roundId && Array.isArray(order.rounds)) {
              const targetRound = order.rounds.find((r) => r.id === body.roundId);
              if (targetRound) targetRound.waiterName = order.waiterName;
            } else if (Array.isArray(order.rounds)) {
              order.rounds.forEach((r) => {
                r.waiterName = order.waiterName;
              });
            }
          }

          // Update specific round status in kitchen
          if (body.roundId && body.roundStatus && Array.isArray(order.rounds)) {
            const targetRound = order.rounds.find((r) => r.id === body.roundId);
            if (targetRound) {
              targetRound.status = body.roundStatus;
            }
            order.status = deriveOverallStatus(order.rounds);
          }

          if (body.status) {
            order.status = body.status;
          }

          if (body.paymentMethod) {
            order.paymentMethod = body.paymentMethod;
          }

          if (body.paymentStatus) {
            order.paymentStatus = body.paymentStatus;
            if (body.paymentStatus === 'paid') {
              order.paidAt = new Date().toISOString();
              if (Array.isArray(order.rounds)) {
                order.rounds.forEach((r) => {
                  if (r.status !== 'served') r.status = 'served';
                });
              }
              order.status = 'completed';
            }
          }

          order.updatedAt = new Date().toISOString();
          saveDb(state);
          broadcast('order_updated');
          return sendJson(res, 200, order);
        }

        // Service Request (Call Waiter / Request Bill / Water)
        if (method === 'POST' && pathname === '/api/service-requests') {
          const body = await readJsonBody(req);
          const reqItem = {
            id: `srv-${Date.now()}`,
            tableNumber: String(body.tableNumber || '1'),
            type: body.type || 'waiter',
            note: body.note || '',
            status: 'pending',
            createdAt: new Date().toISOString(),
          };
          state.serviceRequests.unshift(reqItem);
          saveDb(state);
          broadcast('service_request_created');
          return sendJson(res, 201, reqItem);
        }

        // Resolve Service Request
        if (method === 'PATCH' && pathname.startsWith('/api/service-requests/')) {
          const reqId = pathname.replace('/api/service-requests/', '');
          const target = state.serviceRequests.find((r) => r.id === reqId);
          if (!target) return sendJson(res, 404, { error: 'Request not found' });
          target.status = 'resolved';
          saveDb(state);
          broadcast('service_request_updated');
          return sendJson(res, 200, target);
        }

        // Add Menu Item
        if (method === 'POST' && pathname === '/api/menu') {
          const body = await readJsonBody(req);
          const newItem = {
            id: `item-${Date.now()}`,
            categoryId: body.categoryId || state.categories[0]?.id || 'mains',
            name: body.name || 'New Dish',
            description: body.description || '',
            price: Number(body.price || 0),
            dietary: body.dietary || 'Veg',
            prepTime: body.prepTime || '15 min',
            popular: Boolean(body.popular),
            inStock: body.inStock !== false,
            image: body.image || '',
            addons: Array.isArray(body.addons) ? body.addons : [],
          };
          state.menuItems.push(newItem);
          saveDb(state);
          broadcast('menu_updated');
          return sendJson(res, 201, newItem);
        }

        // Update Menu Item
        if (method === 'PATCH' && pathname.startsWith('/api/menu/')) {
          const itemId = pathname.replace('/api/menu/', '');
          const body = await readJsonBody(req);
          const idx = state.menuItems.findIndex((m) => m.id === itemId);
          if (idx === -1) return sendJson(res, 404, { error: 'Menu item not found' });

          state.menuItems[idx] = {
            ...state.menuItems[idx],
            ...body,
            price: body.price !== undefined ? Number(body.price) : state.menuItems[idx].price,
          };
          saveDb(state);
          broadcast('menu_updated');
          return sendJson(res, 200, state.menuItems[idx]);
        }

        // Delete Menu Item
        if (method === 'DELETE' && pathname.startsWith('/api/menu/')) {
          const itemId = pathname.replace('/api/menu/', '');
          state.menuItems = state.menuItems.filter((m) => m.id !== itemId);
          saveDb(state);
          broadcast('menu_updated');
          return sendJson(res, 200, { ok: true });
        }

        // Add Table (with unique QR code identifier)
        if (method === 'POST' && pathname === '/api/tables') {
          const body = await readJsonBody(req);
          const num = String(body.number || state.tables.length + 1).trim();
          if (state.tables.some((t) => String(t.number) === num)) {
            return sendJson(res, 400, { error: `Table ${num} already exists.` });
          }
          const code = `TBL-${num.padStart(2, '0')}`;
          const newTable = {
            id: `tbl-${Date.now()}`,
            number: num,
            code,
            label: body.label || `Table ${num.padStart(2, '0')}`,
            seats: Number(body.seats || 4),
          };
          state.tables.push(newTable);
          saveDb(state);
          broadcast('tables_updated');
          return sendJson(res, 201, newTable);
        }

        // Delete Table
        if (method === 'DELETE' && pathname.startsWith('/api/tables/')) {
          const tableId = pathname.replace('/api/tables/', '');
          state.tables = state.tables.filter((t) => t.id !== tableId);
          saveDb(state);
          broadcast('tables_updated');
          return sendJson(res, 200, { ok: true });
        }

        return sendJson(res, 404, { error: 'API route not found' });
      } catch (err) {
        console.error('API Error:', err);
        return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
      }
    });
  };

  return {
    name: 'restaurant-qr-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
