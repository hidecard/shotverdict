// Example (v1.6.0+): check the production build after `vite build`.
// Copy the plugin into your own vite.config.ts.
import { defineConfig } from 'vite';
import shotverdict from 'shotverdict/vite';

export default defineConfig({
  plugins: [
    shotverdict({
      routes: ['/', '/pricing'],
      failOn: 'error', // default; 'warn', or 'never' = report only
      // enabled: process.env.CI === 'true', // e.g. gate by env
      // url: 'http://localhost:4173', // check a running server instead of Vite preview
    }),
  ],
});
