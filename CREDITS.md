# Credits

## Third-party assets

| Asset | File | Source | Licence |
|---|---|---|---|
| "Sunny City" (120 bpm loop), background music | `src/assets/audio/music-loop.mp3` (re-encoded from the original OGG to 112 kbps MP3) | [Sunny City](https://opengameart.org/content/sunny-city) by MintoDog, OpenGameArt | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Fredoka (variable, latin subset), HUD / menu font | `src/assets/fonts/fredoka-latin-wght.woff2` | [Fredoka](https://github.com/hafontia/Fredoka-One) by The Fredoka Project Authors, packaged by [Fontsource](https://fontsource.org/fonts/fredoka) (`@fontsource-variable/fredoka` 5.3.0) | [SIL Open Font License 1.1](https://openfontlicense.org/) |

## Models and textures

All 3D models — buildings, street furniture, vehicles, passengers, markers, backdrop — and the
sign / effect textures are generated procedurally in code at startup (`src/render/models/`,
`src/render/effects.ts`, `src/render/blobShadows.ts`). No third-party model or texture files are
used.

## Sound effects

All sound effects — engine, crashes, siren, pick-up, drop-off, coffee, low-time tick, game over,
button clicks — are synthesised at runtime with the Web Audio API (`src/audio/`). No sound-effect
files are used.

Libraries (three.js, Vite, TypeScript) are listed in `package.json` with their own licences.
