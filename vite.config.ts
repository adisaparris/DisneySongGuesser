import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * GitHub Pages serves this project from https://<user>.github.io/<repo-name>/,
 * so every asset URL is prefixed with the repo name. The app itself uses
 * HashRouter, so routes never depend on the server's path handling.
 */
const REPO_NAME = 'DisneySongGuesser';

export default defineConfig({
  base: `/${REPO_NAME}/`,
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    environment: 'node',
  },
});
