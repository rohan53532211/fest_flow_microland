import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Forward /api/* to the Python bridge (server/api_bridge.py), which calls backend.py.
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
});
