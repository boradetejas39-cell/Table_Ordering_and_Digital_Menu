import fs from 'node:fs';
import path from 'node:path';
import { initialState } from '../src/data/initialData.js';

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(process.cwd(), 'server', 'db.json');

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

        if (!Array.isArray(parsed.waiters) || parsed.waiters.length === 0) {
          parsed.waiters = [...initialState.waiters];
          changed = true;
        }

        const waterItem = initialState.menuItems.find((m) => m.id === 'item-11');
        if (waterItem && Array.isArray(parsed.menuItems)) {
          const existingWater = parsed.menuItems.find(
            (m) =>
              m.id === 'item-11' || m.name.toLowerCase().includes('water bottle')
          );
          if (!existingWater) {
            parsed.menuItems.push(structuredClone(waterItem));
            changed = true;
          } else if (Number(existingWater.price) !== 20) {
            existingWater.price = 20;
            changed = true;
          }
        }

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

        if (!parsed.tableSessions || typeof parsed.tableSessions !== 'object') {
          parsed.tableSessions = {};
          changed = true;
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
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Warning: could not persist db.json to disk:', err.message);
  }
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

function setCorsHeaders(req, res) {
  const allowedOrigin = process.env.CORS_ORIGIN || '*';
  const requestOrigin = req.headers.origin;
  if (allowedOrigin === '*') {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else {
    const allowedList = allowedOrigin.split(',').map((s) => s.trim());
    if (requestOrigin && allowedList.includes(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    } else {
      res.setHeader('Access-Control-Allow-Origin', allowedList[0] || '*');
    }
  }
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PATCH, PUT, DELETE, OPTIONS'
  );
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Cache-Control'
  );
}

function sendJson(req, res, status, payload) {
  setCorsHeaders(req, res);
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

export function createRestaurantApiHandler() {
  const clients = new Set();
  const state = loadDb();

  // Periodic SSE keepalive ping every 20s so Render / proxies don't close idle connections
  const heartbeat = setInterval(() => {
    for (const client of clients) {
      try {
        client.write(': keepalive\n\n');
      } catch {
        clients.delete(client);
      }
    }
  }, 20000);
  if (heartbeat.unref) heartbeat.unref();

  function broadcast(eventType = 'state_updated') {
    const message = `data: ${JSON.stringify({
      type: eventType,
      timestamp: Date.now(),
      state,
    })}\n\n`;
    for (const client of clients) {
      try {
        client.write(message);
      } catch {
        clients.delete(client);
      }
    }
  }

  return async function handleApiRequest(req, res, next) {
    if (!req.url || !req.url.startsWith('/api/')) {
      if (typeof next === 'function') return next();
      return false;
    }

    const urlObj = new URL(req.url, 'http://localhost');
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    // Handle CORS Preflight for Vercel -> Render cross-origin requests
    if (method === 'OPTIONS') {
      setCorsHeaders(req, res);
      res.statusCode = 204;
      res.end();
      return true;
    }

    try {
      // Health check endpoint for Render
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(req, res, 200, {
          status: 'ok',
          restaurant: state.restaurant?.name,
          uptime: Math.round(process.uptime()),
        });
      }

      // SSE stream for instant real-time updates
      if (method === 'GET' && pathname === '/api/events') {
        setCorsHeaders(req, res);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write(`data: ${JSON.stringify({ type: 'connected', state })}\n\n`);
        clients.add(res);
        req.on('close', () => {
          clients.delete(res);
        });
        return true;
      }

      // Full restaurant state
      if (method === 'GET' && pathname === '/api/state') {
        return sendJson(req, res, 200, state);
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
        return sendJson(req, res, 200, state.restaurant);
      }

      // Place new order OR add another round of dishes to the table's active unpaid order
      if (method === 'POST' && pathname === '/api/orders') {
        const body = await readJsonBody(req);
        const {
          tableNumber,
          tableCode,
          guestName,
          guestPhone,
          memberCount,
          items,
          notes,
        } = body;

        if (!tableNumber) {
          return sendJson(req, res, 400, {
            error: 'Table QR code is required to place an order.',
          });
        }
        if (!items || !Array.isArray(items) || items.length === 0) {
          return sendJson(req, res, 400, {
            error: 'Please select at least one dish.',
          });
        }

        const existingOrder = state.orders.find(
          (o) =>
            String(o.tableNumber) === String(tableNumber) &&
            o.paymentStatus !== 'paid' &&
            o.status !== 'completed' &&
            o.status !== 'cancelled'
        );

        const resolvedGuestName =
          guestName?.trim() || existingOrder?.guestName || '';
        if (!resolvedGuestName) {
          return sendJson(req, res, 400, {
            error: 'Please enter your name before confirming the order.',
          });
        }

        const resolvedGuestPhone =
          guestPhone?.trim() || existingOrder?.guestPhone || '';
        if (!resolvedGuestPhone) {
          return sendJson(req, res, 400, {
            error: 'Please enter your mobile number before confirming the order.',
          });
        }

        const resolvedMemberCount = Math.max(
          1,
          Number(memberCount || existingOrder?.memberCount || 1)
        );

        const tableMeta = state.tables.find(
          (t) => String(t.number) === String(tableNumber)
        );
        const resolvedTableCode =
          tableCode ||
          tableMeta?.code ||
          `TBL-${String(tableNumber).padStart(2, '0')}`;
        const resolvedTableLabel =
          tableMeta?.label || `Table ${String(tableNumber).padStart(2, '0')}`;
        const taxRate = Number(state.restaurant.taxRate ?? 0.05);
        const nowIso = new Date().toISOString();
        const assignedWaiter =
          existingOrder?.waiterName ||
          pickDefaultWaiter(tableNumber, state.waiters);

        if (!state.tableSessions) state.tableSessions = {};
        state.tableSessions[String(tableNumber)] = {
          tableNumber: String(tableNumber),
          tableCode: resolvedTableCode,
          booked: true,
          status: 'occupied',
          guestName: resolvedGuestName,
          guestPhone: resolvedGuestPhone,
          memberCount: resolvedMemberCount,
          scannedAt:
            state.tableSessions[String(tableNumber)]?.scannedAt || nowIso,
          updatedAt: nowIso,
        };

        if (existingOrder) {
          const prevRounds =
            Array.isArray(existingOrder.rounds) &&
            existingOrder.rounds.length > 0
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
          existingOrder.guestPhone = resolvedGuestPhone;
          existingOrder.memberCount = resolvedMemberCount;
          existingOrder.waiterName = assignedWaiter;

          const totals = computeTotals(existingOrder.items, taxRate);
          Object.assign(existingOrder, totals);
          existingOrder.status = deriveOverallStatus(existingOrder.rounds);
          existingOrder.updatedAt = nowIso;

          saveDb(state);
          broadcast('order_round_added');
          return sendJson(req, res, 200, existingOrder);
        }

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
          guestPhone: resolvedGuestPhone,
          memberCount: resolvedMemberCount,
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
        return sendJson(req, res, 201, newOrder);
      }

      // Update round kitchen status, assigned waiter, OR complete final bill payment
      if (method === 'PATCH' && pathname.startsWith('/api/orders/')) {
        const orderId = pathname.replace('/api/orders/', '');
        const body = await readJsonBody(req);
        const order = state.orders.find((o) => o.id === orderId);
        if (!order) return sendJson(req, res, 404, { error: 'Order not found' });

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

        if (body.roundId && body.roundStatus && Array.isArray(order.rounds)) {
          const targetRound = order.rounds.find((r) => r.id === body.roundId);
          if (targetRound) {
            targetRound.status = body.roundStatus;
          }
          order.status = deriveOverallStatus(order.rounds);
        }

        if (body.status) {
          order.status = body.status;
          if (body.status === 'cancelled' && state.tableSessions) {
            delete state.tableSessions[String(order.tableNumber)];
          }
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
            if (state.tableSessions) {
              delete state.tableSessions[String(order.tableNumber)];
            }
          }
        }

        order.updatedAt = new Date().toISOString();
        saveDb(state);
        broadcast('order_updated');
        return sendJson(req, res, 200, order);
      }

      // Service Request (Call Waiter / Request Bill / Water Bottle)
      if (method === 'POST' && pathname === '/api/service-requests') {
        const body = await readJsonBody(req);
        const qty = Math.max(1, Number(body.quantity || 1));
        const reqItem = {
          id: `srv-${Date.now()}`,
          tableNumber: String(body.tableNumber || '1'),
          type: body.type || 'waiter',
          quantity: body.type === 'water' ? qty : 1,
          unitPrice: body.type === 'water' ? 20 : 0,
          note: body.note || '',
          status: 'pending',
          billed: false,
          createdAt: new Date().toISOString(),
        };
        state.serviceRequests.unshift(reqItem);
        saveDb(state);
        broadcast('service_request_created');
        return sendJson(req, res, 201, reqItem);
      }

      // Resolve Service Request (If type === 'water', automatically add ₹20 per bottle to the table's active bill!)
      if (
        method === 'PATCH' &&
        pathname.startsWith('/api/service-requests/')
      ) {
        const reqId = pathname.replace('/api/service-requests/', '');
        const body = await readJsonBody(req);
        const target = state.serviceRequests.find((r) => r.id === reqId);
        if (!target)
          return sendJson(req, res, 404, { error: 'Request not found' });

        const wasAlreadyBilled = Boolean(target.billed);
        target.status = 'resolved';

        if (target.type === 'water' && !wasAlreadyBilled) {
          const bottles = Math.max(
            1,
            Number(body.quantity || target.quantity || 1)
          );
          const WATER_PRICE = 20;
          target.quantity = bottles;
          target.unitPrice = WATER_PRICE;
          target.billed = true;

          const tblNum = String(target.tableNumber || '1');
          const taxRate = Number(state.restaurant.taxRate ?? 0.05);
          const nowIso = new Date().toISOString();
          const tableMeta = state.tables.find(
            (t) => String(t.number) === tblNum
          );
          const resolvedTableCode =
            tableMeta?.code || `TBL-${tblNum.padStart(2, '0')}`;
          const resolvedTableLabel =
            tableMeta?.label || `Table ${tblNum.padStart(2, '0')}`;
          const assignedWaiter = pickDefaultWaiter(tblNum, state.waiters);

          const existingOrder = state.orders.find(
            (o) =>
              String(o.tableNumber) === tblNum &&
              o.paymentStatus !== 'paid' &&
              o.status !== 'completed' &&
              o.status !== 'cancelled'
          );

          if (existingOrder) {
            const prevRounds =
              Array.isArray(existingOrder.rounds) &&
              existingOrder.rounds.length > 0
                ? existingOrder.rounds
                : [];
            const nextRoundNum = prevRounds.length + 1;
            const waterLineItem = {
              cartItemId: `water-${Date.now()}`,
              menuItemId: 'item-11',
              name: 'Packaged Water Bottle (1L)',
              price: WATER_PRICE,
              quantity: bottles,
              selectedAddons: [],
              note: target.note || 'Delivered via Table Water Request',
              roundNumber: nextRoundNum,
            };
            const waterRound = {
              id: `rnd-water-${Date.now()}`,
              roundNumber: nextRoundNum,
              kotNumber: `${existingOrder.orderNumber}-W${nextRoundNum}`,
              items: [waterLineItem],
              notes: 'Water Bottle Delivered',
              status: 'served', // Already resolved & delivered to customer!
              waiterName: existingOrder.waiterName || assignedWaiter,
              createdAt: nowIso,
            };

            existingOrder.rounds = [...prevRounds, waterRound];
            existingOrder.items = [...existingOrder.items, waterLineItem];
            const totals = computeTotals(existingOrder.items, taxRate);
            Object.assign(existingOrder, totals);
            existingOrder.status = deriveOverallStatus(existingOrder.rounds);
            existingOrder.updatedAt = nowIso;
          } else {
            // Start an active running bill on this table with the delivered water bottle(s)
            const sess = state.tableSessions?.[tblNum];
            const orderNum = state.nextOrderNumber++;
            const waterLineItem = {
              cartItemId: `water-${Date.now()}`,
              menuItemId: 'item-11',
              name: 'Packaged Water Bottle (1L)',
              price: WATER_PRICE,
              quantity: bottles,
              selectedAddons: [],
              note: target.note || 'Delivered via Table Water Request',
              roundNumber: 1,
            };
            const waterRound = {
              id: `rnd-water-${Date.now()}`,
              roundNumber: 1,
              kotNumber: `${orderNum}-W1`,
              items: [waterLineItem],
              notes: 'Water Bottle Delivered',
              status: 'served',
              waiterName: assignedWaiter,
              createdAt: nowIso,
            };
            const totals = computeTotals([waterLineItem], taxRate);

            const newWaterOrder = {
              id: `ord-${Date.now()}`,
              sessionId: `SES-T${tblNum.padStart(2, '0')}-${orderNum}`,
              orderNumber: orderNum,
              tableNumber: tblNum,
              tableCode: resolvedTableCode,
              tableLabel: resolvedTableLabel,
              tableSeats: tableMeta?.seats || 4,
              guestName: sess?.guestName || '',
              guestPhone: sess?.guestPhone || '',
              memberCount: Number(sess?.memberCount || 1),
              waiterName: assignedWaiter,
              items: [waterLineItem],
              rounds: [waterRound],
              notes: '',
              paymentMethod: 'pending',
              paymentStatus: 'unpaid',
              status: 'served',
              ...totals,
              createdAt: nowIso,
              updatedAt: nowIso,
            };

            if (!state.tableSessions) state.tableSessions = {};
            state.tableSessions[tblNum] = {
              ...sess,
              tableNumber: tblNum,
              tableCode: resolvedTableCode,
              booked: true,
              status: 'occupied',
              scannedAt: sess?.scannedAt || nowIso,
              updatedAt: nowIso,
            };

            state.orders.unshift(newWaterOrder);
          }
        }

        saveDb(state);
        broadcast('service_request_updated');
        return sendJson(req, res, 200, target);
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
        return sendJson(req, res, 201, newItem);
      }

      // Update Menu Item
      if (method === 'PATCH' && pathname.startsWith('/api/menu/')) {
        const itemId = pathname.replace('/api/menu/', '');
        const body = await readJsonBody(req);
        const idx = state.menuItems.findIndex((m) => m.id === itemId);
        if (idx === -1)
          return sendJson(req, res, 404, { error: 'Menu item not found' });

        state.menuItems[idx] = {
          ...state.menuItems[idx],
          ...body,
          price:
            body.price !== undefined
              ? Number(body.price)
              : state.menuItems[idx].price,
        };
        saveDb(state);
        broadcast('menu_updated');
        return sendJson(req, res, 200, state.menuItems[idx]);
      }

      // Delete Menu Item
      if (method === 'DELETE' && pathname.startsWith('/api/menu/')) {
        const itemId = pathname.replace('/api/menu/', '');
        state.menuItems = state.menuItems.filter((m) => m.id !== itemId);
        saveDb(state);
        broadcast('menu_updated');
        return sendJson(req, res, 200, { ok: true });
      }

      // Mark Table as Booked / Occupied (Green Dot) immediately when customer scans Table QR
      if (method === 'POST' && pathname === '/api/table-scan') {
        const body = await readJsonBody(req);
        const tblNum = String(body.tableNumber || '').trim();
        if (!tblNum) {
          return sendJson(req, res, 400, { error: 'tableNumber is required' });
        }
        if (!state.tableSessions) state.tableSessions = {};
        const existingSession = state.tableSessions[tblNum];
        const nowIso = new Date().toISOString();

        state.tableSessions[tblNum] = {
          tableNumber: tblNum,
          tableCode:
            body.tableCode ||
            existingSession?.tableCode ||
            `TBL-${tblNum.padStart(2, '0')}`,
          booked: true,
          status: existingSession?.status || 'qr_scanned',
          guestName: body.guestName?.trim() || existingSession?.guestName || '',
          guestPhone:
            body.guestPhone?.trim() || existingSession?.guestPhone || '',
          memberCount: Number(
            body.memberCount || existingSession?.memberCount || 0
          ),
          scannedAt: existingSession?.scannedAt || nowIso,
          updatedAt: nowIso,
        };
        saveDb(state);
        broadcast('table_scanned');
        return sendJson(req, res, 200, state.tableSessions[tblNum]);
      }

      // Release / Reset a scanned table back to Vacant from Admin Panel
      if (method === 'POST' && pathname === '/api/table-release') {
        const body = await readJsonBody(req);
        const tblNum = String(body.tableNumber || '').trim();
        if (state.tableSessions && tblNum) {
          delete state.tableSessions[tblNum];
          saveDb(state);
          broadcast('table_released');
        }
        return sendJson(req, res, 200, { ok: true });
      }

      // Add Table
      if (method === 'POST' && pathname === '/api/tables') {
        const body = await readJsonBody(req);
        const num = String(body.number || state.tables.length + 1).trim();
        if (state.tables.some((t) => String(t.number) === num)) {
          return sendJson(req, res, 400, {
            error: `Table ${num} already exists.`,
          });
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
        return sendJson(req, res, 201, newTable);
      }

      // Delete Table
      if (method === 'DELETE' && pathname.startsWith('/api/tables/')) {
        const tableId = pathname.replace('/api/tables/', '');
        state.tables = state.tables.filter((t) => t.id !== tableId);
        saveDb(state);
        broadcast('tables_updated');
        return sendJson(req, res, 200, { ok: true });
      }

      return sendJson(req, res, 404, { error: 'API route not found' });
    } catch (err) {
      console.error('API Error:', err);
      return sendJson(req, res, 500, {
        error: err.message || 'Internal Server Error',
      });
    }
  };
}
