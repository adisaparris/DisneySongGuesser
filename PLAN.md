# Disney Guessdle — Build Plan

A fan-made Disney song-guessing game with a storybook look, inspired by [SongSpot](https://songspot.net). You hear a tiny slice of a Disney song and try to name it. Every miss or skip plays more of the song.

> **Name:** Disney Guessdle (the working title was AK Songbook). You can rename it by changing `APP_NAME` in `src/config.ts`.

---

## Decisions already made

| Area | Decision |
|---|---|
| Song pool | Animated films, Pixar, Disney Channel & DCOMs, and live-action & stage. Players can filter by each category. |
| Modes | Unlimited (the default), Daily Song, Guess the Movie, and Challenge-a-Friend links |
| Hosting | GitHub Pages: a static site with no backend, unlisted to start |
| Look | Storybook: parchment pages, gold-leaf serif lettering, page-turn transitions |
| Audio | 30-second previews from the Apple iTunes Search API, streamed straight from Apple. Audio is never downloaded or committed to the repo. |
| Stack | Vite + React + TypeScript, plain CSS with design tokens, Fuse.js, Vitest, and GitHub Actions for deploys |

## Constraints that shape the design

- **There is no server.** GitHub Pages only serves static files. That means everything is either pre-generated at build time (song data, the daily schedule) or worked out in the browser (challenge links, and stats kept in localStorage).
- **The site will be unlisted, not private.** On GitHub Free, Pages can only publish from a public repo, and anyone who has the URL can open the site. To keep it out of search results, add a `noindex` meta tag and a `robots.txt`, and don't share the link until launch. Because the repo is public, a curious player could dig the answers out of `songs.json`. That's fine for a game among friends.
- **Spotify can't be the audio source.** Since November 2024, Spotify's API no longer returns 30-second preview URLs to newly registered apps. Apple previews are used instead.
- **The iTunes API allows about 20 calls a minute and needs no key.** Only the build scripts call it, and they wait at least 3.5 seconds between requests. During gameplay the app only streams the stored preview URLs. Audio streams from Apple, so it doesn't count toward the Pages bandwidth limit.
- **Previews are 30-second excerpts and often don't start at the song's intro.** The longest reveal (15 s) still fits inside one. Each song can set an optional `startOffset` so the clip begins at its most recognizable moment.
- **Rules to stay clear of Disney's intellectual property:**
  - No lyrics anywhere in the app or its data.
  - No Disney logos, characters, castle silhouettes, mouse ears, or Disney-style fonts.
  - "Disney" appears only in the app name, "Disney Guessdle": the owner's choice, made knowing the risk. It stays out of the icon and any other mark.
  - The footer reads: *"Fan-made game. Not affiliated with or endorsed by Disney. Song previews and artwork courtesy of Apple Music."*
  - Every reveal links to the track on Apple Music.

---

## How a round works

The reveal ladder comes from SongSpot and has 5 steps, called chapters: **0.1 s → 0.5 s → 2 s → 8 s → 15 s**.

1. The player taps ▶ to hear the clip at its current length and can replay it as often as they like.
2. They type a guess and pick from an autocomplete list, then submit. The list holds every title in the full pool, so it doesn't reveal which category the song is from. Typing a movie's name also lists that movie's songs, for players who know the film but not the title.
3. A wrong guess or a skip moves to the next chapter and a longer clip. A correct guess wins the round. Missing at 15 s loses it.
4. The result page shows the title, movie, year and artwork. The player can hear the full 30-second preview, open the song in Apple Music, go to the next song, or challenge a friend.

**Score:** the chapter number the song was guessed on (1–5), or ✗ for a loss.

---

## Modes

### Unlimited (default)
- Each round picks a random song from the filtered pool. A shuffle bag means no song repeats until the whole pool has been played. The bag is saved in localStorage.
- The streak counts consecutive wins and carries over between visits until a loss, as on SongSpot. The best streak is tracked too.

### Daily Song
- Everyone gets the same song each day. It resets at midnight US Central time, set by `DAILY_TZ` in the config.
- `scripts/build-daily.ts` pre-generates `public/data/daily.json`, which maps each date to a song ID, 365 days ahead. It draws from tier 1–2 songs across every category. There are fewer of those than days in a year, so it cycles: every tier 1–2 song plays once before any song comes back, and a song never returns within 120 days. Because the schedule is fixed ahead of time, adding songs later doesn't change past or future days. `.github/workflows/refresh-daily.yml` reruns it on the 1st of each month, commits the new days and redeploys, so the schedule always runs about a year ahead.
- Players get one attempt a day, and the result is saved. The mode keeps a daily streak and stats: games played, win percentage, and how often each chapter was the winning one.
- Players can share a text result, for example `Disney Guessdle #142 🎵 ⬛⬛🟨✅ (2s)`, with one square per chapter used. It copies to the clipboard or uses the Web Share API.
- The puzzle number counts the days since `LAUNCH_DATE`.

### Guess the Movie
- The audio and chapter ladder are the same, but the answer is the film or show. Autocomplete suggests movie titles.
- Live-action remakes share titles with the originals. Answers are compared as normalized text, so "Beauty and the Beast" matches either version.
- This mode keeps its own streak.

### Challenge a Friend
- After any round, "Challenge a friend" creates a link like `#/c/<code>`. The code holds the song ID, the mode, the sender's result, and an optional sender name. It's encoded as base64url of salted JSON so the song title can't be read from the link.
- The friend plays the same song. Their result screen compares the two scores, for example "Sender got it at 0.5s, you got it at 2s."
- The link also carries the round's starting chapter, last chapter and (on Expert) clip start, so the friend hears the same clips. A checksum makes a link damaged in copying show an error instead of a different challenge.
- A challenge from the Daily Song, opened the same day, plays as the friend's own Daily (one attempt, counted in their stats) and then compares, so it can't spoil their day. Opened on a later day, it plays like any other challenge.

---

## Settings (modeled on SongSpot's)

- **Difficulty:**
  - Easy: tier 1 hits only
  - Medium: tiers 1–2
  - Hard: all tiers
  - Expert: all tiers, and the clip starts at a random point in the preview
  - Impossible: Expert, but only the first 3 chapters (0.1 s, 0.5 s, 2 s)
- **Category:** All / Animated / Pixar / Disney Channel & DCOMs / Live-action & Stage
- **Era:** Any / Classic (before 1989) / Renaissance (1989–1999) / 2000s / 2010s / 2020s. The era comes from the year, so it works for every category.
- **Starting clip:** 0.1, 0.5, 2 or 8 seconds, to begin further up the ladder
- Volume, a Reroll button, and a reduced-motion toggle (which also follows the system's `prefers-reduced-motion` setting)
- Settings apply to Unlimited and Guess the Movie. Daily uses the same pool for everyone, whatever the settings.

---

## Song data pipeline: seed → resolve → review → publish

1. **`data/songs.seed.json`** is the hand-curated source of truth. Claude Code drafts it with titles and metadata only (no lyrics), and Adisa reviews it. The v1 target is about 250 songs: roughly 120 animated, 40 Pixar, 50 Disney Channel & DCOM, and 40 live-action & stage.

2. **Seed entry schema:**
   ```json
   {
     "id": "under-the-sea-1989",
     "title": "Under the Sea",
     "aliases": [],
     "movie": "The Little Mermaid",
     "movieAliases": [],
     "year": 1989,
     "category": "animated",
     "tier": 1,
     "searchHint": "Under the Sea The Little Mermaid original soundtrack",
     "itunesTrackId": null,
     "startOffset": 0
   }
   ```
   - `category` is one of `animated | pixar | channel | live-stage`.
   - `tier` runs from 1 (everyone knows it) to 3 (deep cut).
   - `era` isn't stored. It's worked out from `year`.

3. **`scripts/resolve-songs.ts`** does the following:
   - If an entry has `itunesTrackId`, it calls the Lookup API with that ID. Otherwise it calls the Search API (`entity=song`, `country=us`, `limit=10`) with `searchHint`.
   - It picks the best match. Original soundtrack albums are preferred (the album name contains the movie and "Soundtrack" or "Original"), along with the closest title. Karaoke, instrumental, cover and sing-along versions are rejected unless the seed asks for them.
   - It waits 3.5 s between calls and backs off and retries on 403 or 429 errors. Raw responses are cached in `data/.cache/` (git-ignored), so reruns cost nothing. A full 250-song run takes about 15 minutes the first time.
   - It writes **`public/data/songs.json`** with only the fields the app needs: `id`, `title`, `aliases`, `movie`, `movieAliases`, `year`, `era`, `category`, `tier`, `previewUrl`, `artworkUrl`, `appleMusicUrl`, `trackId` and `startOffset`.
   - It writes **`data/review.md`**, listing songs with no match, low-confidence matches, missing previews, and years that disagree with Apple's release date. Each entry shows the album and artist that were matched, so Adisa can pin the right `itunesTrackId` in the seed.

4. **`.github/workflows/refresh-songs.yml`** runs every month. It re-resolves every song by `trackId` and commits any preview URLs that have changed, since they occasionally change.

5. **Runtime fallback:** if a preview fails to load during a round, the game quietly swaps in another song and logs the failed ID to the console.

---

## Audio engine (the biggest technical risk, so prove it first)

- **Goal:** a 0.1 s clip should really last about 0.1 s, on both desktop and iPhone.
- **Preferred approach:**
  1. `fetch(previewUrl)`, then `decodeAudioData`.
  2. Play it with `AudioBufferSourceNode.start(0, offset, duration)`, adding a 5–10 ms gain fade in and out to avoid clicks. Timing is precise to the sample.
  3. Cache the decoded buffer for each round, and preload the next round's buffer.
- **This approach needs Apple's preview CDN to send CORS headers.** The Phase 0 spike checks whether it does. If CORS blocks it, the fallback is:
  1. Use an `<audio>` element and seek to the offset.
  2. Play it, then stop it with `setTimeout` once the `playing` event fires, ramping the volume down to avoid clicks.
  3. This is less precise, roughly ±20–50 ms. That's acceptable, but document it in the code.
- **On iOS,** the AudioContext has to be created or resumed inside the first tap.
- **Visuals:** a gilded progress ribbon shows which chapters are unlocked, plus a moving playhead.

---

## Storybook design direction

- **Pages:** warm parchment, built from layered radial gradients with a subtle SVG noise texture and vignette edges.
- **Type:**
  - Display: a gold-leaf serif from Google Fonts, such as Cinzel or IM Fell English SC, with a gradient gold fill.
  - Body: EB Garamond or Cormorant Garamond, in deep ink brown.
- **Chapters:** each round's steps are framed as chapters, e.g. *"Chapter I · a tenth of a second."* The 5-part progress ribbon is labeled with Roman numerals.
- **Transitions:** a page-turn between rounds, done with a CSS 3D `rotateY` on a page element. It switches to a simple fade when reduced motion is on.
- **Results:** an illuminated drop cap on the song title, and the album art in an ornate gilt frame made with SVG or `border-image`.
- **Ornaments:** original SVG flourishes, stars, a quill, and a ribbon bookmark that opens Settings. Don't use castles, mouse ears, character silhouettes or Disney-style lettering.
- **Accessibility:** body text must meet WCAG AA contrast. Gold is for display type and ornaments only, never small text.

---

## Repo structure

```
/
├─ CLAUDE.md
├─ PLAN.md
├─ data/
│  ├─ songs.seed.json        # source of truth (hand-curated)
│  ├─ review.md              # generated: matches that need a human check
│  └─ .cache/                # git-ignored iTunes responses
├─ scripts/
│  ├─ resolve-songs.ts       # seed → iTunes → public/data/songs.json
│  └─ build-daily.ts         # → public/data/daily.json
├─ public/
│  ├─ data/songs.json        # generated
│  ├─ data/daily.json        # generated
│  └─ robots.txt
├─ src/
│  ├─ config.ts              # APP_NAME, LADDER, DAILY_TZ, LAUNCH_DATE, etc.
│  ├─ storage.ts             # versioned localStorage helpers
│  ├─ audio/ClipPlayer.ts
│  ├─ game/                  # pure TS, unit-tested
│  │  ├─ round.ts            # state machine
│  │  ├─ match.ts            # normalize + compare answers
│  │  ├─ pool.ts             # filters, tiers, shuffle bag
│  │  ├─ daily.ts
│  │  ├─ share.ts
│  │  └─ challenge.ts        # encode/decode links
│  ├─ components/            # GuessBox, ChapterRibbon, ResultPage, SettingsDrawer...
│  ├─ routes/                # Unlimited, Daily, Movie, Challenge, Stats
│  └─ theme/                 # tokens.css, parchment, ornaments (SVG)
└─ .github/workflows/
   ├─ deploy.yml
   ├─ refresh-songs.yml
   └─ refresh-daily.yml
```

---

## Phases

Claude Code does one phase at a time, ticks off the boxes, and stops for review at the end of each.

### Phase 0: Scaffold & audio spike
- [x] Create a Vite + React + TypeScript app with ESLint, Prettier and Vitest
- [x] Set `base` in `vite.config.ts` to `/<repo-name>/` and use HashRouter
- [x] Add `deploy.yml`, which builds and deploys with `actions/deploy-pages` on every push to `main`
- [x] Add the `noindex` meta tag and `robots.txt`
- [x] Build a spike page with one hard-coded iTunes preview and buttons for 0.1, 0.5, 2, 8 and 15 s. Try the Web Audio approach and the `<audio>` fallback, and report whether CORS allows the first.
- **Done when:** the deployed URL plays a crisp 0.1 s clip in desktop Chrome and iPhone Safari.

### Phase 1: Song data
- [x] Write the seed schema and its TypeScript types, then draft a seed of about 250 songs
- [x] Write `resolve-songs.ts` with caching, throttling and `review.md` output
- [x] Generate `songs.json`. Add Vitest checks for unique IDs, a `previewUrl` on every song, and valid category and tier values.
- **Done when:** `review.md` is short enough for Adisa to fix by hand in one sitting.

### Phase 2: Core round & Unlimited mode
- [x] Build the `ClipPlayer` module from the approach the spike proved
- [x] Build the round state machine: idle → playing → guessing → won or lost
- [x] Build the GuessBox with Fuse.js fuzzy autocomplete. Keyboard: Space plays, Enter guesses, S skips.
- [x] Add skipping, the chapter ladder, the result page, Next song, the shuffle bag and the streak
- [x] Write `storage.ts` with versioned keys
- **Done when:** you can play unlimited rounds and the streak survives a page refresh.

### Phase 3: Settings & filters
- [x] Settings drawer with difficulty, category, era, starting clip, volume and reroll
- [x] Save settings, and say so when a filter combination has fewer than 10 songs
- **Done when:** every filter changes the pool correctly (covered by unit tests).

### Phase 4: Daily Song & sharing
- [x] Write `build-daily.ts` and generate `daily.json`
- [x] Daily route with one attempt a day, the saved result, a countdown to the next song, and stats with a distribution chart
- [x] Share text using the clipboard or Web Share API
- **Done when:** the daily song changes at midnight Central and a refresh can't replay it.

### Phase 5: Guess the Movie
- [x] Movie autocomplete, movie answer matching including the remake cases, and a separate streak

### Phase 6: Challenge links
- [x] Encode and decode in `challenge.ts`, with unit tests that round-trip the data
- [x] Challenge route, plus a results comparison that handles invalid or old links cleanly

### Phase 7: Storybook polish
- [x] Parchment theme, fonts, chapter ribbon, page-turn transition, drop cap, gilt frame, ornaments
- [x] Footer disclaimer, Apple Music links, and a favicon and social-preview image (original art only)
- [x] Contrast pass and reduced-motion pass

### Phase 8: QA & soft launch
- [x] Unit tests for daily picking, share text, challenge links and answer matching
- [x] Optional Playwright smoke test
- [ ] Manual checks: iPhone Safari, Android Chrome, desktop, keyboard only, reduced motion, slow network
  - Done in emulation (Chromium): phones from 320 to 440 px wide, desktop, keyboard only, reduced motion and Slow 3G. Fixes: a tighter phone header so a round starts above the fold, Enter sends a challenge, and the song list loads alongside the script.
  - Still to do by hand, on a real iPhone (Safari) and Android phone (Chrome):
    1. Open the link from a text message. Nothing scrolls sideways, and Play and the guess box are on screen.
    2. With the iPhone's silent switch on, tap Play: chapter I is audible and crisp.
    3. Type "frozen": the list of songs isn't hidden behind the keyboard, and a tap picks one.
    4. Finish a round: the artwork shows and Listen plays the preview.
    5. Lock the phone mid-round, unlock it, tap Play: the clip still plays.
    6. Share a Daily result into a chat: the share sheet opens, and the link shows the preview card.
    7. Send yourself a challenge and open it: same song, and a verdict at the end.
- [ ] Share the unlisted link with a few friends and collect feedback

---

## Later ideas

- A dark "night reading" theme
- Page-rustle sound effects
- Holiday or seasonal song packs
- Achievements
- An installable PWA
- More categories, such as film scores
- Real leaderboards. These would need a backend such as Supabase, which GitHub Pages alone can't provide.
