import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During `npm run dev` the frontend runs on :5173 and proxies /api to the
// backend on :4000, so there are no CORS surprises in local development.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
