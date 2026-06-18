# Color to Transparent

A browser-based tool that removes specific colors from images and exports PNGs with transparency. Upload one or more images, pick the colors you want to make transparent, preview the results, and download each processed file.

Everything runs **entirely in your browser** — images are never uploaded to a server.

## Features

- **Multi-image upload** — drag-and-drop or file picker; process several images in one session
- **Multiple target colors** — remove more than one color per image
- **Color picker** — choose a color manually with a picker and hex input
- **Eyedropper** — click any uploaded thumbnail to sample a pixel color
- **Tolerance control** — match near-colors to handle JPEG compression and anti-aliased edges
- **Live preview** — original and processed views update automatically as you change settings
- **Per-image download** — export each result as `{original-name}-transparent.png`

## Quick start

### Prerequisites

- [Node.js](https://nodejs.org/) 18 or later
- npm (included with Node.js)

### Install and run

```bash
git clone <your-repo-url>
cd color-to-transparent   # or your project folder name
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### Production build

```bash
npm run build
npm run preview   # serve the dist/ folder locally
```

Static assets are written to `dist/` and can be deployed to any static host (GitHub Pages, Netlify, Vercel, S3, etc.).

## Usage

1. **Upload images** — drag files onto the drop zone, or click **Choose files**. Supported formats: PNG, JPEG, WebP, GIF, BMP.
2. **Add colors to remove** — use the color picker and **Add** button, or click an original thumbnail to sample a color with the eyedropper.
3. **Adjust tolerance** — use the slider (0–100, default 10). Higher values match similar shades; lower values require a closer match.
4. **Preview** — the processed column updates automatically when colors or tolerance change.
5. **Download** — click **Download PNG** on any card to save that image with transparency.

Use **Clear all** to reset the session and free memory from loaded images.

### Tolerance

Color matching uses **per-channel tolerance**: for each pixel, red, green, and blue must each be within ±N of the target color (where N is the slider value).

| Value | Behavior |
|-------|----------|
| `0` | Exact match only |
| `5–15` | Good default for PNGs and clean backgrounds |
| `20–30` | Helps with JPEG artifacts and soft edges |
| `40–60` | Aggressive; may remove similar but unintended colors |
| `70–100` | Very aggressive; use only when you need to wipe a broad range of similar shades |

### Tips

- For a solid background, sample the background with the eyedropper rather than guessing the hex value.
- If edges look jagged, increase tolerance slightly.
- If too much of the image becomes transparent, decrease tolerance or remove extra swatches.
- Very large images are processed on the main thread; processing may take a moment for high-resolution files.

## Supported formats

| Format | Upload | Export |
|--------|--------|--------|
| PNG | Yes | Yes (with alpha) |
| JPEG | Yes | Yes (as PNG) |
| WebP | Yes | Yes (as PNG) |
| GIF | Yes | Yes (as PNG) |
| BMP | Yes | Yes (as PNG) |
| SVG | No | — |

SVG and other non-raster formats are rejected with an inline error message.

## How it works

1. Each uploaded file is loaded into an offscreen `<canvas>` via the Canvas API.
2. Pixel data is read with `getImageData`.
3. For each pixel, if **any** selected color matches within tolerance, the alpha channel is set to `0`.
4. The result is exported with `canvas.toBlob('image/png')` and shown in the preview.

Re-processing is debounced (150 ms) when colors or tolerance change, so slider adjustments stay responsive.

## Project structure

```
├── index.html              # App shell
├── package.json
├── tsconfig.json
├── src/
│   ├── main.ts             # State, event wiring, debounced processing
│   ├── ui.ts               # DOM layout, controls, preview grid
│   ├── imageProcessor.ts   # Canvas pixel logic, color matching, PNG export
│   ├── types.ts            # Shared TypeScript interfaces
│   └── styles.css          # Layout and theme
└── public/                 # Static assets (favicon)
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server with hot reload |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Serve the production build locally |

## Tech stack

- [Vite](https://vitejs.dev/) — dev server and bundler
- [TypeScript](https://www.typescriptlang.org/) — type safety
- HTML5 Canvas API — image processing (no runtime dependencies)

## Browser support

Works in modern browsers that support the Canvas API, `File` API, and ES2023 features (Chrome, Firefox, Safari, Edge). Requires JavaScript enabled.

## Privacy

All image processing happens locally in your browser. No images, colors, or metadata are sent to any server when using the app locally or from a static deployment.
