import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { restaurantApiPlugin } from './server/apiPlugin.js';

// Vite SPA config (v4: required customer name, visible order phases, waiter assignment & water bottle)
export default defineConfig({
  appType: 'spa',
  plugins: [react(), restaurantApiPlugin()],
  server: {
    port: 5173,
    host: true,
  },
});
