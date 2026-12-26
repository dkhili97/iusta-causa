import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Chemins relatifs : la page est ouverte depuis le disque.
  base: './',
  plugins: [react()],
  // La politique de sécurité de la page interdit les ressources incorporées.
  build: { target: 'chrome140', assetsInlineLimit: 0, modulePreload: false },
});
