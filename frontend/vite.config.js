import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // The shared data pack (users.csv, events.csv, registrations.csv) lives at the
    // repo root, one level above this folder. Allow the dev server to read it.
    fs: { allow: ['..'] },
  },
});
