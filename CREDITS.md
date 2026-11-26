# Credits

## Third-party assets

| Asset | File | Source | Licence |
|---|---|---|---|
| Fredoka (variable, latin subset), HUD / menu font | `src/assets/fonts/fredoka-latin-wght.woff2` | [Fredoka](https://github.com/hafontia/Fredoka-One) by The Fredoka Project Authors, packaged by [Fontsource](https://fontsource.org/fonts/fredoka) (`@fontsource-variable/fredoka` 5.3.0) | [SIL Open Font License 1.1](https://openfontlicense.org/) |

## Models and textures

All 3D models — buildings, street furniture, vehicles, passengers, markers, backdrop — and the
sign / effect textures are generated procedurally in code at startup (`src/render/models/`,
`src/render/effects.ts`, `src/render/blobShadows.ts`). No third-party model or texture files are
used.

Libraries (three.js, Vite, TypeScript) are listed in `package.json` with their own licences.
