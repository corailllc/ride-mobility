import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Une seule base de code, quatre applications (une page par app)
export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  worker: { format: 'es' },
  server: { fs: { allow: ['..'] } },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        portal: resolve(__dirname, 'index.html'),
        'super-console': resolve(__dirname, 'super-console/index.html'),
        console: resolve(__dirname, 'console/index.html'),
        driver: resolve(__dirname, 'driver/index.html'),
        owner: resolve(__dirname, 'owner/index.html'),
        passenger: resolve(__dirname, 'passenger/index.html'),
        kiosk: resolve(__dirname, 'kiosk/index.html'),
        tablet: resolve(__dirname, 'tablet/index.html'),
        avi: resolve(__dirname, 'avi/index.html'),
      },
    },
  },
});
