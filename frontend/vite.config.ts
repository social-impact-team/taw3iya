import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@shared': path.resolve(import.meta.dirname, '../shared/index.ts'), '@': path.resolve(import.meta.dirname, 'src') } },
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:4000', '/uploads': 'http://localhost:4000' } },
  test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'] },
});
