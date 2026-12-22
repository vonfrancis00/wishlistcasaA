import { defineConfig } from 'vite';
import { randomUUID } from 'node:crypto';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command }) => {
  const version = command === 'build' ? randomUUID() : null;

  return {
    define: { __WISHLIST_BUILD_VERSION__: JSON.stringify(version) },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'wishlist-build-version',
        apply: 'build',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'wishlist-version.json',
            source: JSON.stringify({ version }),
          });
        },
      },
    ],
  };
});
