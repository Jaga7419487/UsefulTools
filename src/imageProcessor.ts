import type { RGB } from "./types";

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

export function sampleColorFromImage(
    img: HTMLImageElement,
    clickX: number,
    clickY: number,
    displayWidth: number,
    displayHeight: number,
): RGB {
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
    return { r, g, b };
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
