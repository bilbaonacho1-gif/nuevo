import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:https` sirve el juego por HTTPS en la red local:
// iOS/Android sólo entregan datos del giroscopio en contextos seguros.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'https' ? [basicSsl()] : [],
  server: { host: mode === 'https' ? true : undefined },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
}));
