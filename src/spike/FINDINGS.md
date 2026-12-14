# Audio spike findings (Phase 0)

Checked 2026-12-14 with one preview: "Under the Sea" (Soundtrack Version), iTunes trackId 1440800842.

## CORS: allowed, so Web Audio works

Apple's preview CDN (`audio-ssl.itunes.apple.com`), requested with `Origin: https://adisaparris.github.io`, answers:

```
Access-Control-Allow-Origin: *
Access-Control-Allow-Headers: range
Access-Control-Allow-Methods: HEAD, GET, PUT
Access-Control-Expose-Headers: *
```

Range requests (206) and `OPTIONS` preflights get the same headers. The file is about 975 KB of AAC
(`audio/x-m4p`) for 29.98 s, and Chromium decodes it with `decodeAudioData`.

So the preferred engine (fetch → `decodeAudioData` → `AudioBufferSourceNode.start(when, offset, duration)`)
is the one to build. The `<audio>` engine stays in the spike as the documented fallback in case
Apple ever drops CORS.

## Measurements (headless Chromium 158 on Linux, built site via `vite preview`)

| Chapter | Web Audio                       | `<audio>` element (media clock advance) |
| ------- | ------------------------------- | --------------------------------------- |
| 0.1 s   | exactly 0.100 s (4,410 samples) | 0.095 s (−5 ms)                         |
| 0.5 s   | exactly 0.500 s (22,050)        | 0.424 s (−76 ms)                        |
| 2 s     | exactly 2.000 s (88,200)        | 1.931 s (−69 ms)                        |
| 8 s     | exactly 8.000 s (352,800)       | 7.980 s (−20 ms)                        |
| 15 s    | exactly 15.000 s (661,500)      | 14.920 s (−80 ms)                       |

- Web Audio's `ended` event fires within one or two render quanta (0–11 ms) of the scheduled end.
- The `<audio>` path is off by tens of milliseconds and started 9–38 ms after the tap.
- At a start offset of 25 s, `clipWindow` pulled the 15 s chapter back to 14.98 s so it fits.
- Cold fetch took ~640 ms and decode ~290 ms, so preloading the next round's buffer (as planned) matters.

## Loudness at the edges

Neither preview tested fades in from silence: the first 0.1 s measures −17 to −25 dBFS, in line with
the rest of the clip. Chapter I at offset 0 is audible. If a track does turn out to start silent,
ClipPlayer has the decoded buffer and could skip the silence itself.

## Carry into Phase 2's ClipPlayer

- Create the `AudioContext` early (it starts suspended, and decoding works then); call `resume()`
  synchronously inside the tap handler, which iOS requires.
- Set `navigator.audioSession.type = 'playback'` where it exists (Safari 16.4+). Otherwise iPhone's
  silent switch mutes Web Audio, while `<audio>` ignores it.
- 8 ms fades (at most a quarter of the clip) and a 20 ms scheduling lead, via `src/audio/clipMath.ts`.
- Read `byteLength` before `decodeAudioData`: decoding detaches the `ArrayBuffer`.
- Each preview is about 1 MB: preload one song ahead, not the pool.

## Still to confirm on real devices

The Phase 0 "done when" needs the deployed URL tested by hand on desktop Chrome and iPhone Safari:
does a 0.1 s clip sound crisp, does the first tap unlock audio, and does it play with the silent
switch on.
