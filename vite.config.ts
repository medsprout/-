import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' keeps the build portable (works from any sub-path or a static host).
export default defineConfig({
  plugins: [react()],
  base: './',
});
