/**
 * Renders the site's bitmap art from its sources, with Playwright's Chromium:
 *
 *   public/favicon.svg            → public/favicon-32.png, public/apple-touch-icon.png
 *   scripts/art/social-card.html  → public/social-preview.jpg (1200×630, for link previews)
 *
 *   npm run art:render
 *
 * Rerun it after changing either source, and commit the sources and the images together.
 * Playwright isn't a project dependency, because this only runs when the art changes. If it
 * isn't installed, the script says how to add it for one run.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The slice of Playwright's API this script uses. */
type Page = {
  setContent(html: string): Promise<void>;
  goto(url: string): Promise<unknown>;
  evaluate(expression: string): Promise<unknown>;
  screenshot(options: {
    path: string;
    type?: 'png' | 'jpeg';
    quality?: number;
    omitBackground?: boolean;
  }): Promise<unknown>;
};
type Browser = {
  newPage(options: {
    viewport: { width: number; height: number };
    deviceScaleFactor: number;
  }): Promise<Page>;
  close(): Promise<void>;
};
type Playwright = { chromium: { launch(): Promise<Browser> } };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAVICON_SVG = join(ROOT, 'public/favicon.svg');
const SOCIAL_HTML = join(ROOT, 'scripts/art/social-card.html');

function loadPlaywright(): Playwright {
  try {
    return createRequire(import.meta.url)('playwright') as Playwright;
  } catch {
    console.error(
      'Playwright is needed to render the art, and it isn’t installed.\n' +
        'Install it for this run (it won’t be added to package.json):\n\n' +
        '  npm install --no-save playwright\n' +
        '  npx playwright install chromium\n',
    );
    process.exit(1);
  }
}

/** A page holding only the icon, at `size` pixels square. */
function iconPage(svg: string, size: number): string {
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return (
    '<!doctype html><style>html,body{margin:0;background:transparent}img{display:block}</style>' +
    `<img src="${src}" width="${size}" height="${size}" alt="">`
  );
}

async function renderIcon(
  browser: Browser,
  svg: string,
  size: number,
  out: string,
  transparent: boolean,
): Promise<void> {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  await page.setContent(iconPage(svg, size));
  await page.screenshot({ path: join(ROOT, out), type: 'png', omitBackground: transparent });
  console.log(`wrote ${out}`);
}

async function main(): Promise<void> {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  try {
    const svg = readFileSync(FAVICON_SVG, 'utf8');
    await renderIcon(browser, svg, 32, 'public/favicon-32.png', true);
    // iOS rounds the corners itself and fills transparency with black, so the touch icon is a
    // full square.
    const square = svg.replace(/(<rect id="tile"[^>]*?) rx="[\d.]+"/, '$1 rx="0"');
    if (square === svg) throw new Error('favicon.svg has no <rect id="tile" rx="…"> to square off');
    await renderIcon(browser, square, 180, 'public/apple-touch-icon.png', false);

    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
    });
    await page.goto(pathToFileURL(SOCIAL_HTML).href);
    const fontsLoaded = await page.evaluate(
      `document.fonts.ready.then(() =>
        document.fonts.check('700 124px "Cinzel Variable"') &&
        document.fonts.check('italic 46px "EB Garamond Variable"'))`,
    );
    if (fontsLoaded !== true) {
      throw new Error('The social card’s fonts didn’t load. Run `npm install` first.');
    }
    await page.screenshot({
      path: join(ROOT, 'public/social-preview.jpg'),
      type: 'jpeg',
      quality: 88,
    });
    console.log('wrote public/social-preview.jpg');
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
