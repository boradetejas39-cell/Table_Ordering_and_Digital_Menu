import { createRestaurantApiHandler } from './apiHandler.js';

export function restaurantApiPlugin() {
  const apiHandler = createRestaurantApiHandler();

  return {
    name: 'restaurant-qr-api',
    configureServer(server) {
      server.middlewares.use(apiHandler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(apiHandler);
    },
  };
}
