import { expect, test, type Page } from '@playwright/test';

type Song = { id: string; title: string; movie: string };

/** Fails the test on any script error or console error, except artwork that didn't load. */
function watchForErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Cover art comes from Apple's image servers; a missing picture isn't a bug.
    if (
      m.text().startsWith('Failed to load resource') &&
      m.location().url.includes('mzstatic.com')
    ) {
      return;
    }
    errors.push(m.text());
  });
  return errors;
}

const stored = <T>(page: Page, key: string) =>
  page.evaluate(
    (k) => JSON.parse(localStorage.getItem(`aksb:v1:${k}`) ?? 'null'),
    key,
  ) as Promise<T>;

const songs = (page: Page) =>
  page.evaluate(async () => (await fetch('data/songs.json')).json()) as Promise<Song[]>;

/** Waits for the first clip to load. */
const ready = (page: Page) => expect(page.locator('.play-button')).toBeEnabled({ timeout: 20_000 });

async function guess(page: Page, text: string) {
  const box = page.getByRole('combobox');
  await box.fill(text);
  await box.press('Escape'); // close the suggestions so Enter submits exactly what was typed
  await box.press('Enter');
}

const skip = (page: Page) => page.getByRole('button', { name: /^(Skip|Give up)/ }).click();

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = watchForErrors(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('Unlimited: a wrong guess, then the right one, then the next song', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const all = await songs(page);
  const id = (await stored<{ round: { songId: string } }>(page, 'unlimited:game')).round.songId;
  const answer = all.find((s) => s.id === id)!;
  const wrong = all.find((s) => s.title !== answer.title)!;

  // Typing shows suggestions; a wrong guess opens the next chapter.
  await page.getByRole('combobox').fill(wrong.title.slice(0, 5));
  await expect(page.getByRole('option').first()).toBeVisible();
  await guess(page, wrong.title);
  await expect(page.locator('.round__status')).toContainText(wrong.title);

  await guess(page, answer.title.toLowerCase());
  await expect(page.locator('.result__title-text')).toHaveText(answer.title);
  await expect(page.locator('.result__verdict')).toBeVisible();

  // The result survives a reload, and Next song starts a fresh round.
  await page.reload();
  await expect(page.locator('.result__title-text')).toHaveText(answer.title);
  await page.getByRole('button', { name: /Next song/ }).click();
  await ready(page);
  const next = (await stored<{ round: { songId: string } }>(page, 'unlimited:game')).round.songId;
  expect(next).not.toBe(id);
});

test('Daily: one attempt a day, kept after a reload', async ({ page }) => {
  await page.goto('./#/daily');
  await expect(page.locator('.daily__title')).toContainText(/\d/);
  await ready(page);
  for (let i = 0; i < 5; i++) await skip(page);
  await expect(page.locator('.result')).toBeVisible();
  await expect(page.locator('.daily__next')).toBeVisible();
  await expect(page.getByRole('button', { name: /Next song/ })).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.result')).toBeVisible();
  await expect(page.locator('.round')).toHaveCount(0);
});

test('Guess the Movie: suggests movies, and accepts the movie', async ({ page }) => {
  await page.goto('./#/movie');
  await ready(page);
  const all = await songs(page);
  const id = (await stored<{ round: { songId: string } }>(page, 'movie:game')).round.songId;
  const answer = all.find((s) => s.id === id)!;

  await page.getByRole('combobox').fill(answer.movie.slice(0, 6));
  await expect(page.getByRole('option').first()).toBeVisible();
  await guess(page, answer.movie);
  await expect(page.locator('.result__verdict')).toBeVisible();
  // In this mode the movie is the headline and the song sits beneath it.
  await expect(page.locator('.result__title-text')).toContainText(
    answer.movie.replace(/ \(\d{4}\)$/, ''),
  );
  await expect(page.locator('.result__movie')).toContainText(answer.title);
});

test('Challenge: a link sent after a round opens the same song for a friend', async ({
  page,
  context,
  browser,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./');
  await ready(page);
  const id = (await stored<{ round: { songId: string } }>(page, 'unlimited:game')).round.songId;
  for (let i = 0; i < 5; i++) await skip(page);
  await expect(page.locator('.result')).toBeVisible();

  await page.getByRole('button', { name: 'Challenge a friend' }).click();
  await expect(page.getByRole('button', { name: 'Send the challenge' })).toBeVisible();
  // Enter in the name field sends it, like pressing the button.
  await page.getByLabel(/Your name/).fill('Sam');
  await page.getByLabel(/Your name/).press('Enter');
  await expect(page.getByText('Copied')).toBeVisible();
  const message = await page.evaluate(() => navigator.clipboard.readText());
  const link = message.split('\n').find((line) => line.includes('#/c/'))!;
  expect(link).toContain('/DisneySongGuesser/#/c/');
  expect(page.url()).not.toContain('?'); // the form never submits to the server

  // A friend in a fresh browser opens it.
  const friendContext = await browser.newContext();
  const friend = await friendContext.newPage();
  const friendErrors = watchForErrors(friend);
  await friend.goto(link);
  await expect(friend.locator('.challenge__title')).toContainText('Sam');
  await ready(friend);
  const game = await stored<{ round: { songId: string } }>(friend, 'challenge:game');
  expect(game.round.songId).toBe(id);
  for (let i = 0; i < 5; i++) await skip(friend);
  await expect(friend.locator('.verdict')).toBeVisible();
  expect(friendErrors).toEqual([]);
  await friendContext.close();
});

test('Challenge: a broken link says so instead of crashing', async ({ page }) => {
  await page.goto('./#/c/not-a-real-code');
  await expect(page.getByRole('link', { name: 'Play Unlimited instead' })).toBeVisible();
  await expect(page.locator('.play-button')).toHaveCount(0);
});

test('Settings: the drawer opens, saves a choice and closes with Escape', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  const drawer = page.locator('dialog[open]');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('radio', { name: /^Expert/ }).check();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  expect((await stored<{ difficulty: string }>(page, 'settings')).difficulty).toBe('expert');
});

test('An unknown page offers a way back', async ({ page }) => {
  await page.goto('./#/no-such-page');
  await expect(page.getByRole('link', { name: 'Back to the first page' })).toBeVisible();
  await expect(page.locator('footer')).toContainText('Not affiliated with or endorsed by Disney');
});
