# Disney Guessdle

A fan-made Disney song-guessing game with a storybook look, in the style of SongSpot. It's a static site hosted on GitHub Pages.
**The full roadmap is in `PLAN.md`.** Work one phase at a time, tick off tasks in `PLAN.md` as you finish them, and stop for review at the end of each phase.

## Stack
Vite + React + TypeScript · plain CSS with tokens in `src/theme/tokens.css` · Fuse.js · Vitest · GitHub Actions → GitHub Pages

## Commands
- `npm run dev`: run the local dev server
- `npm run build`: must pass before any phase counts as done
- `npm test`: run Vitest
- `npm run test:e2e`: Playwright smoke tests against the built site, on desktop and phone sizes (run `npm run build` first; clips stream from Apple, so it needs the network)
- `npm run songs:resolve`: turn the seed into `public/data/songs.json` and `data/review.md` via iTunes
- `npm run songs:daily`: regenerate `public/data/daily.json`
- `npm run art:render`: re-render the PNG icons and `public/social-preview.jpg` from `public/favicon.svg` and `scripts/art/social-card.html` (needs Playwright)

## Hard rules
- **There's no backend.** Everything has to work as static files served from `/<repo-name>/`. Use HashRouter, and never assume the site is served from the root path.
- **Audio only ever comes from Apple preview URLs, streamed at runtime.** Never download, commit, re-encode or proxy audio files.
- **Only code in `scripts/` calls the iTunes Search or Lookup API.** The app never calls it during gameplay. Make at most 1 request every 3.5 seconds, and cache responses on disk.
- **No song lyrics anywhere:** not in data, UI, hints, tests or comments.
- **No Disney logos, characters, castle silhouettes, mouse ears or Disney-style fonts.** Every ornament is original SVG or CSS.
- **The app is named "Disney Guessdle"; that's the owner's choice.** Keep "Disney" out of the icon and any other mark, never use Disney's own marks or artwork, and always keep the footer disclaimer.
- **`data/songs.seed.json` is the source of truth.** Everything in `public/data/*.json` is generated, so never edit it by hand.
- **All persistence goes through `src/storage.ts`, using versioned keys (`aksb:v1:*`).**
- **Answers are matched on normalized strings plus aliases, never on IDs.** Normalizing means lowercasing, stripping punctuation and accents, turning "&" into "and", and dropping a leading "the".
- **Respect `prefers-reduced-motion`.** Body text must meet WCAG AA contrast on the parchment. Gold is for display type and ornaments only.

## Conventions
- Game logic in `src/game/` is pure TypeScript with no React, and it's unit-tested.
- Config constants (app name, reveal ladder, daily timezone, launch date) live in `src/config.ts`.
- Make small commits, one per task, with clear messages.
- If something in `PLAN.md` turns out not to work (for example, CORS on Apple's previews), stop, explain the problem, and propose an alternative before changing course.
