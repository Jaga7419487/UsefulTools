# Useful Tools

A browser-based collection of small utilities. Everything runs **entirely in your browser** — nothing is uploaded to a server.

## Tools

| Tool | What it does |
|------|----------------|
| **Global color remove** | Make every pixel matching selected color(s) transparent |
| **Connected region remove** | Click a pixel; only the connected matching region becomes transparent |
| **DEC / HEX / OCT / BIN** | Instantly convert non-negative integers between four number bases |
| **Two's complement** | Encode signed integers and decode fixed-width binary or hexadecimal values |
| **File converter** | Convert common image, audio, and video formats locally with FFmpeg WebAssembly |

Switch tools with the **Tool** dropdown in the sidebar.

## Features

- **Multi-image upload** — drag-and-drop or file picker; process several images in one session
- **Global color remove** — multiple target colors, picker + hex, eyedropper from thumbnails
- **Connected region remove** — click to flood-fill a local region; multiple clicks add regions (OR)
- **Tolerance** — match near-colors for JPEG edges and anti-aliasing
- **Gap seal** (connected mode) — break thin same-color bridges so separated areas stay separate
- **Live preview** — original and processed views update as settings change
- **Per-image download** — export each result as `{original-name}-transparent.png`
- **Base converter** — edit decimal, hexadecimal, octal, or binary and instantly update the other three
- **Two's complement converter** — switch between signed, unsigned, hexadecimal, and binary views at 2–256 bits
- **File converter** — choose any supported target in the same media category, track progress, and download the converted result

## Quick start

### Prerequisites

- [Node.js](https://nodejs.org/) 18 or later
- npm (included with Node.js)

### Install and run

```bash
git clone <your-repo-url>
cd UsefulTools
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

### Shared

1. **Upload images** — drag files onto the drop zone, or click **Choose files**. Supported: PNG, JPEG, WebP, GIF, BMP.
2. **Choose a tool** from the dropdown.
3. **Adjust tolerance** (0–100, default 10) as needed.
4. **Download** — click **Download PNG** on any card.

Use **Clear all** to reset the session and free memory.

### Global color remove

1. Add colors with the picker + **Add**, or click an original thumbnail to sample.
2. Preview updates for all matching pixels across each image.

### Connected region remove

1. Click an original preview to select a starting pixel (samples its color and floods from there).
2. Click again to add more regions on the same or other images.
3. Raise **Gap seal** if a thin crack in a divider causes the fill to leak into another area.
4. Use **Clear seeds** to reset region selections.

### DEC / HEX / OCT / BIN

1. Enter a non-negative integer in any field.
2. Read or copy the instantly updated values from the other three fields.

Hexadecimal, octal, and binary inputs also accept `0x`, `0o`, and `0b` prefixes. Large integers are supported.

### Two's complement

1. Choose a common bit width (8, 16, 32, or 64), or enter a custom width from 2–256 bits.
2. Enter a signed decimal value, unsigned storage value, hexadecimal pattern, or binary pattern.
3. Read or copy the synchronized representations and inspect the highlighted sign bit.

Binary and hexadecimal fields accept spaces, underscores, and `0b` / `0x` prefixes. Values that do not fit the selected width show a range error. Reducing the bit width wraps the current value to the new width.

### File converter

1. Choose **File converter** from the tool dropdown.
2. Drop one or more supported files into the upload area (maximum 100 MB per file).
3. Choose any output format in the same category as the source.
4. Click **Convert**, wait for local processing to finish, then download the result.

The FFmpeg conversion engine is loaded only when first needed and adds an approximately 31 MB download. HEIC/HEIF conversion lazy-loads a separate ~1 MB decoder or ~6 MB encoder. The production site may reload once to enable the browser isolation required by the HEIC encoder. Audio/video conversion remains single-threaded, so large files can be slow and may exceed memory on lower-powered devices.

Supported file-converter formats:

- **Images:** JPEG/JPG, JFIF, PNG, TIFF/TIF, HEIC, HEIF, GIF, WebP, BMP
- **Audio:** MP3, WAV, M4A, AAC, OGG, FLAC, WebA
- **Video:** MP4, WebM, MOV

Conversion is available between any two listed formats in the same category. Cross-category conversion is intentionally unavailable. Animated GIF stays animated for GIF/WebP targets; static targets use its first frame. Animated WebP input is exported from its first frame.

HEIC/HEIF decoding and encoding use a dedicated libheif-based WebAssembly worker because the bundled FFmpeg version does not support the container. MIDI is excluded because it contains musical instructions rather than recorded audio.

### Tolerance

Color matching uses **per-channel tolerance**: red, green, and blue must each be within ±N of the target.

| Value | Behavior |
|-------|----------|
| `0` | Exact match only |
| `5–15` | Good default for PNGs and clean backgrounds |
| `20–30` | Helps with JPEG artifacts and soft edges |
| `40–60` | Aggressive; may remove similar but unintended colors |
| `70–100` | Very aggressive; use only for a broad range of similar shades |

### Gap seal (connected mode)

| Value | Behavior |
|-------|----------|
| `0` | Classic flood fill — any touching path of matching pixels connects |
| `1` | Ignore ~1–2 px bridges (e.g. a 1px crack in a separator line) |
| `2+` | Ignore thicker accidental bridges (soft edges, imperfect separators) |

Algorithm: erode the match mask → flood fill → dilate → intersect with the original match mask.

## Supported image-editor formats

| Format | Upload | Export |
|--------|--------|--------|
| PNG | Yes | Yes (with alpha) |
| JPEG | Yes | Yes (as PNG) |
| WebP | Yes | Yes (as PNG) |
| GIF | Yes | Yes (as PNG) |
| BMP | Yes | Yes (as PNG) |
| SVG | No | — |

## How it works

1. Each uploaded file is loaded into an offscreen `<canvas>` via the Canvas API.
2. **Global:** every pixel matching any selected color within tolerance gets alpha `0`.
3. **Connected:** from each seed, a 4-connected flood fill (with optional gap seal) marks the region; those pixels get alpha `0`.
4. Results are exported with `canvas.toBlob('image/png')`.

Re-processing is debounced (150 ms) when settings change.

## Project structure

```
├── index.html              # App shell
├── package.json
├── tsconfig.json
├── src/
│   ├── main.ts             # State, event wiring, debounced processing
│   ├── ui.ts               # DOM layout, controls, preview grid
│   ├── imageProcessor.ts   # Canvas pixel logic, flood fill, PNG export
│   ├── fileConverter.ts    # FFmpeg loading, format validation, transcoding
│   ├── baseConverter.ts     # Number-base parsing and formatting
│   ├── twosComplement.ts    # Signed fixed-width conversion logic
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
- HTML5 Canvas API — native image editing
- FFmpeg WebAssembly — lazy-loaded local image, audio, and video conversion
- icodec/libheif WebAssembly — dedicated HEIC/HEIF decoding and encoding

## Browser support

Works in modern browsers that support the Canvas API, `File` API, Web Workers, WebAssembly, service workers, and ES2023 features (Chrome, Firefox, Safari, Edge). Requires JavaScript enabled.

## Privacy

All processing happens locally in your browser. Files, images, colors, and metadata are not uploaded to a conversion server. The browser downloads the FFmpeg WebAssembly engine the first time the File converter is used.
