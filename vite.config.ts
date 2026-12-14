import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * GitHub Pages serves this project from https://<user>.github.io/<repo-name>/,
 * so every asset URL is prefixed with the repo name. The app itself uses
 * HashRouter, so routes never depend on the server's path handling.
 */
const REPO_NAME = 'DisneySongGuesser';

/** Where Pages publishes the site. Link previews need absolute URLs, so index.html uses this. */
const SITE_URL = `https://adisaparris.github.io/${REPO_NAME}/`;

/** Fills in %SITE_URL% in index.html. */
const siteUrl: Plugin = {
  name: 'site-url',
  transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', SITE_URL),
};

export default defineConfig({
  base: `/${REPO_NAME}/`,
  plugins: [react(), siteUrl],
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    environment: 'node',
  },
});
