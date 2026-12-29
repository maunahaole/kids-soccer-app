import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const django = 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { '/api': django, '/_allauth': django, '/accounts': django } },
});
