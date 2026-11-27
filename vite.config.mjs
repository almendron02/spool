import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: {
    include: ['pdf-lib'],
  },
});
