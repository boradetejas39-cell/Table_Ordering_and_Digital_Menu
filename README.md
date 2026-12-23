# QR Code Restaurant Ordering System

A full-stack, real-time **QR Code Dine-In Ordering & Restaurant Management System** built for modern table self-service, featuring separate per-table QR codes, multi-round active table orders, live order phase tracking, waiter assignment, Indian Rupee (`₹`) pricing with 5% GST (`2.5% CGST + 2.5% SGST`), dynamic UPI QR checkout, and dedicated **Kitchen (`/kitchen`)** and **Admin (`/admin`)** panels.

---

## Key Features

### 1. Customer QR Ordering Interface (`/` & `/table/:tableNumber`)
- **Per-Table Auto-Filled Session:** Scanning a table's dedicated QR code (e.g., `/table/4?qr=TBL-04`) opens the ordering interface with the **Table Number**, **QR ID**, and **Seating Area** pre-filled and locked.
- **1-Tap Multi-Item Selection:** Add multiple dishes directly from menu cards with inline `[- 1 +]` quantity steppers, dietary filters (`Veg` / `Non-Veg` / `Chef's Picks`), search, and optional dish add-ons & cooking notes.
- **Required Customer Name:** Validates customer name before confirming an order and keeps it pre-filled for subsequent rounds on the same table.
- **Active Running Order Until Final Payment:** Orders stay active throughout the meal (even after dishes are served) so guests can keep ordering additional rounds (`Batch 1`, `Batch 2`, etc.) or tap **`+1 More`** to repeat any dish onto the same consolidated bill.
- **Live 4-Stage Order Phase Tracker & Assigned Waiter:** Displays live order progression (**`Pending` → `Processing` → `Ready` → `Served`**) and the **Waiter Name** bringing the order in real time.
- **Indian Rupee (`₹`) & GST Self-Checkout:** Consolidated itemized GST bill (`2.5% CGST + 2.5% SGST = 5% GST`) with dynamic **UPI QR Code** (`GPay / PhonePe / Paytm`) and Card payment options that settle and close the table session.

### 2. Standalone Kitchen Display Panel (`/kitchen`)
- **Completely Separated from Customer & Financial Views:** Dedicated operational sidebar with **zero revenue or financial figures exposed**.
- **Granular Order Pipeline Sections:**
  - **Pending Orders:** Newly placed customer orders/batches waiting for acceptance.
  - **Processing Orders:** Active cooking queue with elapsed timers, add-ons, and chef notes.
  - **Ready to Serve:** Plated dishes waiting for table delivery.
  - **Served Orders:** Delivered kitchen batches.
  - **Table Alerts:** Real-time water refill and server assistance calls from tables.
  - **Dish Stock (86 Board):** 1-click *In Stock / Sold Out* availability toggle.
- **Waiter Assignment:** Assign or update which waiter is delivering each order/batch, updating the customer's screen instantaneously.

### 3. Standalone Admin & Revenue Panel (`/admin`)
- **Revenue & GST Billing System:** Tracks **Collected Revenue (`₹`)**, **Pending Unpaid Active Tabs (`₹`)**, **Gross Order Volume (`₹`)**, **Total 5% GST Collected**, **Average Ticket Value**, **Payment Mode Split** (`UPI`, `Card`, `Cash/POS`), **Top Revenue Dishes**, and **Table-Wise Revenue**.
- **Full Order Stage Management:** Separate sections for **Pending Orders**, **Processing Orders**, **Ready to Serve**, **Payment Pending Tabs** (with 1-click UPI or Cash/POS settlement), **Completed Orders**, and **Table Alerts**.
- **Menu & `₹` Pricing Manager:** Add new dishes in `₹`, upload/link dish photos, toggle stock status, or remove items.
- **Separate Table QR Code Studio:** Generates unique QR codes for every table (`TBL-01`, `TBL-02`, etc.), downloads print-ready **Table Tent PNG Cards**, and supports 1-click sheet printing.
- **Branding, Waiters & UPI Configuration:** Manage restaurant name, tagline, merchant UPI ID, waiter roster, service hours, and hero image.

---

## Application Routes

| Interface | URL Path | Description |
| :--- | :--- | :--- |
| **Customer Ordering (Default)** | `http://localhost:5173/` | Main customer ordering landing page |
| **Per-Table QR Ordering** | `http://localhost:5173/table/1?qr=TBL-01` | Pre-filled & locked customer interface for a specific table (`1`, `2`, `3`, ...) |
| **Kitchen Panel (KDS)** | `http://localhost:5173/kitchen` | Standalone multi-section kitchen workflow panel (no revenue) |
| **Admin Panel** | `http://localhost:5173/admin` | Standalone admin, revenue analytics, menu & table QR studio |

---

## Tech Stack

- **Frontend:** React 18, Vite 6, Lucide Icons, Custom Luxury Fine-Dining CSS
- **Backend & Real-Time Sync:** Node.js Vite Middleware REST API + **Server-Sent Events (`/api/events`)** for instant cross-device updates
- **Persistence:** Auto-migrating local JSON datastore (`server/db.json`) seeded from `src/data/initialData.js`
- **QR Generation:** Local offline `qrcode` Canvas/PNG generator (for both per-table tent cards and dynamic UPI payment QRs)

---

## Project Structure

```text
├── public/
│   └── images/
│       └── hero-bg.jpg           # Restaurant hero background photo
├── server/
│   ├── apiPlugin.js              # REST API + real-time SSE + DB persistence
│   └── db.json                   # Auto-generated runtime database
├── src/
│   ├── api/
│   │   └── client.js             # Frontend API client helpers
│   ├── components/
│   │   ├── CustomerView.jsx      # Customer QR menu, live phase tracker & checkout
│   │   ├── KitchenView.jsx       # /kitchen multi-section KDS panel
│   │   └── AdminView.jsx         # /admin revenue, orders, menu & QR studio
│   ├── data/
│   │   └── initialData.js        # Initial INR menu, waiters, tables & settings
│   ├── utils/
│   │   └── currency.js           # Indian Rupee (₹ / en-IN) currency formatter
│   ├── App.jsx                   # Path router (/, /table/:id, /kitchen, /admin)
│   ├── index.css                 # Fine-dining theme, responsive & print styles
│   └── main.jsx                  # React entry point
├── index.html
├── package.json
└── vite.config.js
```

---

## Getting Started

### Prerequisites
- **Node.js** `v18+` (tested on `v25.x`) and **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Start the Development Server
```bash
npm run dev
```
- Open **`http://localhost:5173/`** (or **`http://localhost:5173/table/1?qr=TBL-01`**) for the Customer Ordering Page.
- Open **`http://localhost:5173/kitchen`** in another tab for the Kitchen Panel.
- Open **`http://localhost:5173/admin`** in another tab for the Admin & Revenue Panel.
- *(Tip: Because Vite runs with `--host`, devices on the same Wi-Fi network can scan the Table QR codes using your machine's local network IP address set in `/admin` → **Table QR Codes**.)*

### 3. Build & Preview Production Bundle
```bash
npm run build
npm run preview
```
