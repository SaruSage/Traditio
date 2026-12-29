import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('firebase')) return 'vendor-firebase';
          if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('canvg')) {
            return 'vendor-pdf';
          }
          if (id.includes('qrcode') || id.includes('jsqr')) return 'vendor-qr';
          return undefined;
        },
      },
    },
  },
});
