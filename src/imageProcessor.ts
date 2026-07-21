import type { RGB, RegionSeed } from "./types";

const RASTER_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
    "image/bmp",
]);

export function isRasterImage(file: File): boolean {
    if (RASTER_TYPES.has(file.type)) return true;
    const ext = file.name.split(".").pop()?.toLowerCase();
    return (
        ext === "png" ||
        ext === "jpg" ||
        ext === "jpeg" ||
        ext === "webp" ||
        ext === "gif" ||
        ext === "bmp"
    );
}

function colorMatches(r: number, g: number, b: number, target: RGB, tolerance: number): boolean {
    return (
        Math.abs(r - target.r) <= tolerance &&
        Math.abs(g - target.g) <= tolerance &&
        Math.abs(b - target.b) <= tolerance
    );
}

export function rgbToHex({ r, g, b }: RGB): string {
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function hexToRgb(hex: string): RGB | null {
    const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!match) return null;
    const n = parseInt(match[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error(`Failed to load ${file.name}`));
        };
        img.src = url;
    });
}

export interface SampledPixel {
    color: RGB;
    x: number;
    y: number;
}

export function samplePixelFromImage(
    img: HTMLImageElement,
    clickX: number,
    clickY: number,
    displayWidth: number,
    displayHeight: number,
): SampledPixel {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas not supported");

    ctx.drawImage(img, 0, 0);
    const scaleX = img.naturalWidth / displayWidth;
    const scaleY = img.naturalHeight / displayHeight;
    const x = Math.min(Math.floor(clickX * scaleX), img.naturalWidth - 1);
    const y = Math.min(Math.floor(clickY * scaleY), img.naturalHeight - 1);
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    return { color: { r, g, b }, x, y };
}

/** @deprecated Prefer samplePixelFromImage when coordinates are needed. */
export function sampleColorFromImage(
    img: HTMLImageElement,
    clickX: number,
    clickY: number,
    displayWidth: number,
    displayHeight: number,
): RGB {
    return samplePixelFromImage(img, clickX, clickY, displayWidth, displayHeight).color;
}

export function makeColorsTransparent(
    img: HTMLImageElement,
    colors: RGB[],
    tolerance: number,
): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas not supported");

    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = imageData;

    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const matched = colors.some((c) => colorMatches(r, g, b, c, tolerance));
        if (matched) data[i + 3] = 0;
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas;
}

function buildMatchMask(
    data: Uint8ClampedArray,
    width: number,
    height: number,
    target: RGB,
    tolerance: number,
): Uint8Array {
    const mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            if (colorMatches(data[i], data[i + 1], data[i + 2], target, tolerance)) {
                mask[y * width + x] = 1;
            }
        }
    }
    return mask;
}

/** Square structuring-element erode by radius N (each pass shrinks by 1). */
function erodeMask(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
    let current = mask;
    for (let pass = 0; pass < radius; pass++) {
        const next = new Uint8Array(width * height);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const idx = y * width + x;
                if (!current[idx]) continue;
                let keep = 1;
                for (let dy = -1; dy <= 1 && keep; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = x + dx;
                        const ny = y + dy;
                        if (nx < 0 || ny < 0 || nx >= width || ny >= height || !current[ny * width + nx]) {
                            keep = 0;
                            break;
                        }
                    }
                }
                next[idx] = keep;
            }
        }
        current = next;
    }
    return current;
}

/** Square structuring-element dilate by radius N. */
function dilateMask(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
    let current = mask;
    for (let pass = 0; pass < radius; pass++) {
        const next = new Uint8Array(width * height);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const idx = y * width + x;
                if (!current[idx]) continue;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = x + dx;
                        const ny = y + dy;
                        if (nx >= 0 && ny >= 0 && nx < width && ny < height) {
                            next[ny * width + nx] = 1;
                        }
                    }
                }
            }
        }
        current = next;
    }
    return current;
}

/** 4-connected BFS flood fill. Returns a mask of visited pixels. */
function floodFillMask(
    walkable: Uint8Array,
    width: number,
    height: number,
    seedX: number,
    seedY: number,
): Uint8Array {
    const filled = new Uint8Array(width * height);
    const seedIdx = seedY * width + seedX;
    if (!walkable[seedIdx]) return filled;

    const stackX = [seedX];
    const stackY = [seedY];
    filled[seedIdx] = 1;

    while (stackX.length > 0) {
        const x = stackX.pop()!;
        const y = stackY.pop()!;
        const neighbors = [
            [x + 1, y],
            [x - 1, y],
            [x, y + 1],
            [x, y - 1],
        ];
        for (const [nx, ny] of neighbors) {
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const nIdx = ny * width + nx;
            if (filled[nIdx] || !walkable[nIdx]) continue;
            filled[nIdx] = 1;
            stackX.push(nx);
            stackY.push(ny);
        }
    }
    return filled;
}

function orMasks(a: Uint8Array, b: Uint8Array): void {
    for (let i = 0; i < a.length; i++) {
        if (b[i]) a[i] = 1;
    }
}

function andMasks(a: Uint8Array, b: Uint8Array): Uint8Array {
    const out = new Uint8Array(a.length);
    for (let i = 0; i < a.length; i++) {
        out[i] = a[i] && b[i] ? 1 : 0;
    }
    return out;
}

/**
 * Flood-fill from each seed with optional gap sealing:
 * erode match mask → fill → dilate → intersect original match.
 * If the seed was eroded away, fill on the original mask instead.
 */
export function makeConnectedColorsTransparent(
    img: HTMLImageElement,
    seeds: Pick<RegionSeed, "x" | "y" | "color">[],
    tolerance: number,
    gapSeal: number,
): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas not supported");

    ctx.drawImage(img, 0, 0);
    if (seeds.length === 0) return canvas;

    const width = canvas.width;
    const height = canvas.height;
    const imageData = ctx.getImageData(0, 0, width, height);
    const { data } = imageData;
    const result = new Uint8Array(width * height);
    const radius = Math.max(0, Math.min(8, Math.floor(gapSeal)));

    for (const seed of seeds) {
        const sx = Math.max(0, Math.min(width - 1, seed.x));
        const sy = Math.max(0, Math.min(height - 1, seed.y));
        const match = buildMatchMask(data, width, height, seed.color, tolerance);
        if (!match[sy * width + sx]) continue;

        let walkable = match;
        if (radius > 0) {
            const eroded = erodeMask(match, width, height, radius);
            if (eroded[sy * width + sx]) {
                walkable = eroded;
            }
            // else: seed eroded away — fall back to original match mask
        }

        let filled = floodFillMask(walkable, width, height, sx, sy);
        if (radius > 0 && walkable !== match) {
            filled = andMasks(dilateMask(filled, width, height, radius), match);
        }
        orMasks(result, filled);
    }

    for (let i = 0; i < result.length; i++) {
        if (result[i]) data[i * 4 + 3] = 0;
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error("Failed to export PNG"))),
            "image/png",
        );
    });
}

export async function processImageFile(
    file: File,
    colors: RGB[],
    tolerance: number,
): Promise<Blob> {
    const img = await loadImageFromFile(file);
    const canvas = makeColorsTransparent(img, colors, tolerance);
    return canvasToPngBlob(canvas);
}

export async function processImageFileConnected(
    file: File,
    seeds: Pick<RegionSeed, "x" | "y" | "color">[],
    tolerance: number,
    gapSeal: number,
): Promise<Blob> {
    const img = await loadImageFromFile(file);
    const canvas = makeConnectedColorsTransparent(img, seeds, tolerance, gapSeal);
    return canvasToPngBlob(canvas);
}
