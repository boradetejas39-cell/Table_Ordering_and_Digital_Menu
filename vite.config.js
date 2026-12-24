import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { restaurantApiPlugin } from './server/apiPlugin.js';

// Vite SPA config (v6: ₹20/bottle water auto-billing upon resolving water request)
export default defineConfig({
  appType: 'spa',
  plugins: [react(), restaurantApiPlugin()],
  server: {
    port: 5173,
    host: true,
  },
});
