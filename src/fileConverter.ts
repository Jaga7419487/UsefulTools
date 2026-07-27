import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';
import {
  decodeHeicToPng,
  encodePngToHeic,
  unloadHeicCodec,
} from './heicCodec';
import type { ConversionCategory, ConversionFormat } from './types';

export const MAX_CONVERSION_FILE_SIZE = 100 * 1024 * 1024;

export interface FormatDefinition {
  extension: ConversionFormat;
  label: string;
  category: ConversionCategory;
  mimeType: string;
}

export const CONVERSION_FORMATS: readonly FormatDefinition[] = [
  { extension: 'jpeg', label: 'JPEG', category: 'image', mimeType: 'image/jpeg' },
  { extension: 'jfif', label: 'JFIF', category: 'image', mimeType: 'image/jpeg' },
  { extension: 'png', label: 'PNG', category: 'image', mimeType: 'image/png' },
  { extension: 'tiff', label: 'TIFF', category: 'image', mimeType: 'image/tiff' },
  { extension: 'heic', label: 'HEIC', category: 'image', mimeType: 'image/heic' },
  { extension: 'heif', label: 'HEIF', category: 'image', mimeType: 'image/heif' },
  { extension: 'gif', label: 'GIF', category: 'image', mimeType: 'image/gif' },
  { extension: 'webp', label: 'WebP', category: 'image', mimeType: 'image/webp' },
  { extension: 'bmp', label: 'BMP', category: 'image', mimeType: 'image/bmp' },
  { extension: 'mp3', label: 'MP3', category: 'audio', mimeType: 'audio/mpeg' },
  { extension: 'wav', label: 'WAV', category: 'audio', mimeType: 'audio/wav' },
  { extension: 'm4a', label: 'M4A', category: 'audio', mimeType: 'audio/mp4' },
  { extension: 'aac', label: 'AAC', category: 'audio', mimeType: 'audio/aac' },
  { extension: 'ogg', label: 'OGG', category: 'audio', mimeType: 'audio/ogg' },
  { extension: 'flac', label: 'FLAC', category: 'audio', mimeType: 'audio/flac' },
  { extension: 'weba', label: 'WebA', category: 'audio', mimeType: 'audio/webm' },
  { extension: 'mp4', label: 'MP4', category: 'video', mimeType: 'video/mp4' },
  { extension: 'webm', label: 'WebM', category: 'video', mimeType: 'video/webm' },
  { extension: 'mov', label: 'MOV', category: 'video', mimeType: 'video/quicktime' },
] as const;

const FORMAT_BY_EXTENSION = new Map(
  CONVERSION_FORMATS.map((format) => [format.extension, format]),
);

let ffmpegPromise: Promise<import('@ffmpeg/ffmpeg').FFmpeg> | null = null;

export function getFileExtension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? '';
}

export function getFormatDefinition(extension: string): FormatDefinition | null {
  const normalized = extension === 'jpg' ? 'jpeg' : extension === 'tif' ? 'tiff' : extension;
  return FORMAT_BY_EXTENSION.get(normalized as ConversionFormat) ?? null;
}

export function getFormatsForCategory(category: ConversionCategory): readonly FormatDefinition[] {
  return CONVERSION_FORMATS.filter((format) => format.category === category);
}

export function getDefaultTarget(source: ConversionFormat): ConversionFormat {
  const sourceDefinition = getFormatDefinition(source);
  if (!sourceDefinition) throw new Error('Unsupported source format.');
  const preferredTargets: Record<ConversionCategory, ConversionFormat> = {
    image: 'png',
    audio: 'mp3',
    video: 'mp4',
  };
  const preferred = preferredTargets[sourceDefinition.category];
  if (preferred !== source) return preferred;
  return (
    getFormatsForCategory(sourceDefinition.category).find(
      (format) => format.extension !== source,
    )?.extension ?? source
  );
}

export function validateConversionFile(file: File): FormatDefinition {
  if (file.size > MAX_CONVERSION_FILE_SIZE) {
    throw new Error(`${file.name} is larger than the 100 MB limit.`);
  }

  const extension = getFileExtension(file.name);
  if (extension === 'mid' || extension === 'midi') {
    throw new Error('MIDI is not audio and is not supported by this converter.');
  }

  const definition = getFormatDefinition(extension);
  if (!definition) {
    throw new Error(`${file.name} does not use a supported file extension.`);
  }
  return definition;
}

export function createOutputFilename(filename: string, target: ConversionFormat): string {
  const baseName = filename.replace(/\.[^.]+$/, '') || 'converted';
  return `${baseName}.${target}`;
}

async function getFFmpeg(onEngineStatus: (message: string) => void) {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      onEngineStatus('Loading the local conversion engine (about 31 MB)…');
      const { FFmpeg } = await import('@ffmpeg/ffmpeg');
      const ffmpeg = new FFmpeg();
      await ffmpeg.load({ coreURL, wasmURL });
      onEngineStatus('Conversion engine ready.');
      return ffmpeg;
    })().catch((error) => {
      ffmpegPromise = null;
      throw error;
    });
  }
  return ffmpegPromise;
}

export function unloadConversionEngine() {
  const activeEngine = ffmpegPromise;
  ffmpegPromise = null;
  if (activeEngine) {
    void activeEngine.then((ffmpeg) => ffmpeg.terminate()).catch(() => {});
  }
  unloadHeicCodec();
}

function imageArgs(target: ConversionFormat): string[] {
  switch (target) {
    case 'jpeg':
    case 'jfif':
      return ['-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '2', '-f', 'mjpeg'];
    case 'png':
      return ['-frames:v', '1', '-c:v', 'png', '-f', 'image2', '-update', '1'];
    case 'tiff':
      return ['-frames:v', '1', '-c:v', 'tiff', '-f', 'tiff'];
    case 'heic':
    case 'heif':
      throw new Error('HEIC and HEIF use the dedicated image codec.');
    case 'gif':
      return ['-c:v', 'gif'];
    case 'webp':
      return ['-c:v', 'libwebp', '-loop', '0', '-f', 'webp'];
    case 'bmp':
      return ['-frames:v', '1', '-c:v', 'bmp', '-f', 'image2', '-update', '1'];
    default:
      throw new Error('Invalid image target format.');
  }
}

function audioArgs(target: ConversionFormat): string[] {
  switch (target) {
    case 'mp3':
      return ['-vn', '-c:a', 'libmp3lame', '-q:a', '2'];
    case 'wav':
      return ['-vn', '-c:a', 'pcm_s16le'];
    case 'm4a':
      return ['-vn', '-c:a', 'aac', '-b:a', '192k'];
    case 'aac':
      return ['-vn', '-c:a', 'aac', '-b:a', '192k', '-f', 'adts'];
    case 'ogg':
      return ['-vn', '-c:a', 'libvorbis', '-q:a', '5'];
    case 'flac':
      return ['-vn', '-c:a', 'flac'];
    case 'weba':
      return ['-vn', '-c:a', 'libopus', '-b:a', '128k', '-f', 'webm'];
    default:
      throw new Error('Invalid audio target format.');
  }
}

function videoArgs(target: ConversionFormat): string[] {
  switch (target) {
    case 'mp4':
      return [
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-movflags', '+faststart',
      ];
    case 'webm':
      return [
        '-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0',
        '-c:a', 'libopus',
      ];
    case 'mov':
      return [
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
      ];
    default:
      throw new Error('Invalid video target format.');
  }
}

function buildArguments(
  inputName: string,
  outputName: string,
  category: ConversionCategory,
  target: ConversionFormat,
): string[] {
  const conversionArgs =
    category === 'image'
      ? imageArgs(target)
      : category === 'audio'
        ? audioArgs(target)
        : videoArgs(target);
  return ['-i', inputName, '-map_metadata', '-1', ...conversionArgs, outputName];
}

export interface ConversionResult {
  blob: Blob;
  filename: string;
}

async function convertWithFFmpeg(
  file: File,
  target: ConversionFormat,
  onProgress: (progress: number) => void,
  onEngineStatus: (message: string) => void,
): Promise<ConversionResult> {
  const source = validateConversionFile(file);
  const targetDefinition = getFormatDefinition(target);
  if (!targetDefinition || targetDefinition.category !== source.category) {
    throw new Error('Choose an output format from the same media category.');
  }

  const ffmpeg = await getFFmpeg(onEngineStatus);
  const token = crypto.randomUUID();
  const inputName = `input-${token}.${source.extension}`;
  const outputName = `output-${token}.${target}`;
  const logLines: string[] = [];
  const progressHandler = ({ progress }: { progress: number }) => {
    const safeProgress = Number.isFinite(progress) ? progress : 0;
    onProgress(Math.max(0, Math.min(1, safeProgress)));
  };
  const logHandler = ({ message }: { message: string }) => {
    if (!message.trim() || message === 'Aborted()') return;
    logLines.push(message);
    if (logLines.length > 20) logLines.shift();
  };

  ffmpeg.on('progress', progressHandler);
  ffmpeg.on('log', logHandler);
  let resetEngine = false;
  try {
    onEngineStatus('Writing the file into the local conversion engine…');
    const { fetchFile } = await import('@ffmpeg/util');
    await ffmpeg.writeFile(inputName, await fetchFile(file));
    onEngineStatus('Converting…');
    onProgress(0.05);
    const timeoutMs = source.category === 'video' ? 30 * 60_000 : 2 * 60_000;
    const exitCode = await ffmpeg.exec(
      buildArguments(inputName, outputName, source.category, target),
      timeoutMs,
    );
    if (exitCode === 1 && logLines.length === 0) {
      resetEngine = true;
      throw new Error('Conversion timed out. Try a smaller file or reload the page.');
    }
    if (exitCode !== 0) {
      const usefulLog = [...logLines].reverse().find((line) =>
        /unknown encoder|unable to find|not found|unsupported|invalid argument|error while|failed to|could not|timeout/i.test(
          line,
        ),
      );
      throw new Error(usefulLog ?? logLines.at(-1) ?? `FFmpeg exited with code ${exitCode}.`);
    }

    onProgress(0.9);
    const data = await ffmpeg.readFile(outputName);
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    const buffer = new Uint8Array(bytes).buffer as ArrayBuffer;
    onProgress(1);
    onEngineStatus('Conversion complete.');
    return {
      blob: new Blob([buffer], { type: targetDefinition.mimeType }),
      filename: createOutputFilename(file.name, target),
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (/timed out|timeout|aborted/i.test(detail)) resetEngine = true;
    throw new Error(
      `This source/target codec combination is unavailable in the browser engine. ${detail}`,
    );
  } finally {
    ffmpeg.off('progress', progressHandler);
    ffmpeg.off('log', logHandler);
    await Promise.allSettled([
      ffmpeg.deleteFile(inputName),
      ffmpeg.deleteFile(outputName),
    ]);
    if (resetEngine) {
      ffmpegPromise = null;
      ffmpeg.terminate();
    }
  }
}

function isHeicFormat(format: ConversionFormat): boolean {
  return format === 'heic' || format === 'heif';
}

async function isAnimatedWebp(file: File): Promise<boolean> {
  if (getFileExtension(file.name) !== 'webp') return false;
  const data = new DataView(await file.arrayBuffer());
  if (data.byteLength < 20) return false;

  let offset = 12;
  while (offset + 8 <= data.byteLength) {
    const type = String.fromCharCode(
      data.getUint8(offset),
      data.getUint8(offset + 1),
      data.getUint8(offset + 2),
      data.getUint8(offset + 3),
    );
    if (type === 'ANIM' || type === 'ANMF') return true;
    const size = data.getUint32(offset + 4, true);
    offset += 8 + size + (size % 2);
  }
  return false;
}

async function decodeImageBitmap(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    // Some PNGs fail createImageBitmap but still decode through HTMLImageElement.
    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error('Could not decode this image in the browser.'));
        element.src = url;
      });
      return await createImageBitmap(image);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

async function browserImageToFormat(
  file: Blob,
  target: 'jpeg' | 'jfif' | 'png' | 'webp',
): Promise<Blob> {
  const bitmap = await decodeImageBitmap(file);
  try {
    if (bitmap.width < 1 || bitmap.height < 1) {
      throw new Error('Decoded image has invalid dimensions.');
    }
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { alpha: target === 'png' || target === 'webp' });
    if (!context) throw new Error('Canvas is unavailable in this browser.');
    if (target === 'jpeg' || target === 'jfif') {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(bitmap, 0, 0);
    const definition = getFormatDefinition(target);
    if (!definition) throw new Error('Unsupported browser image target.');
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        resolve,
        definition.mimeType,
        target === 'jpeg' || target === 'jfif' || target === 'webp' ? 0.92 : undefined,
      );
    });
    if (!blob || blob.size === 0) {
      throw new Error(`Browser could not encode ${target.toUpperCase()}.`);
    }
    return blob;
  } finally {
    bitmap.close();
  }
}

async function browserImageToPng(file: Blob): Promise<Blob> {
  return browserImageToFormat(file, 'png');
}

function completedImageResult(
  originalName: string,
  target: ConversionFormat,
  blob: Blob,
): ConversionResult {
  return {
    blob,
    filename: createOutputFilename(originalName, target),
  };
}

type BrowserImageTarget = 'jpeg' | 'jfif' | 'png' | 'webp';
type BrowserImageSource = BrowserImageTarget | 'bmp' | 'gif';

function isBrowserImageTarget(format: ConversionFormat): format is BrowserImageTarget {
  return format === 'jpeg' || format === 'jfif' || format === 'png' || format === 'webp';
}

function isBrowserImageSource(format: ConversionFormat): format is BrowserImageSource {
  return (
    format === 'jpeg' ||
    format === 'jfif' ||
    format === 'png' ||
    format === 'bmp' ||
    format === 'webp' ||
    format === 'gif'
  );
}

export async function convertFile(
  file: File,
  target: ConversionFormat,
  onProgress: (progress: number) => void,
  onEngineStatus: (message: string) => void,
): Promise<ConversionResult> {
  const source = validateConversionFile(file);
  const targetDefinition = getFormatDefinition(target);
  if (!targetDefinition || targetDefinition.category !== source.category) {
    throw new Error('Choose an output format from the same media category.');
  }

  if (source.category !== 'image') {
    return convertWithFFmpeg(file, target, onProgress, onEngineStatus);
  }

  let pngSource: Blob | null = null;
  if (isHeicFormat(source.extension)) {
    onEngineStatus('Loading the HEIC/HEIF decoder…');
    onProgress(0);
    pngSource = await decodeHeicToPng(file);
  } else if (source.extension === 'webp' && await isAnimatedWebp(file)) {
    onEngineStatus('Extracting the first animated WebP frame…');
    onProgress(0);
    pngSource = await browserImageToPng(file);
  }

  // Prefer the browser codec for common image pairs so PNG/JPEG never depends on
  // a cold FFmpeg WASM load. Do not silently fall back — that path was hanging.
  if (
    !pngSource &&
    !isHeicFormat(target) &&
    isBrowserImageSource(source.extension) &&
    isBrowserImageTarget(target)
  ) {
    onEngineStatus('Converting with the browser image codec…');
    onProgress(0.2);
    const converted = await browserImageToFormat(file, target);
    onProgress(1);
    onEngineStatus('Conversion complete.');
    return completedImageResult(file.name, target, converted);
  }

  if (isHeicFormat(target)) {
    if (!pngSource) {
      if (source.extension === 'png') {
        pngSource = file;
      } else if (isBrowserImageSource(source.extension)) {
        onEngineStatus('Preparing a PNG intermediate…');
        pngSource = await browserImageToPng(file);
      } else {
        const pngResult = await convertWithFFmpeg(file, 'png', onProgress, onEngineStatus);
        pngSource = pngResult.blob;
      }
    }
    onEngineStatus('Encoding HEIC/HEIF in the image worker…');
    const encoded = await encodePngToHeic(pngSource);
    onProgress(1);
    onEngineStatus('Conversion complete.');
    return completedImageResult(
      file.name,
      target,
      new Blob([encoded], { type: targetDefinition.mimeType }),
    );
  }

  if (pngSource) {
    if (isBrowserImageTarget(target)) {
      const converted =
        target === 'png' ? pngSource : await browserImageToFormat(pngSource, target);
      onProgress(1);
      onEngineStatus('Conversion complete.');
      return completedImageResult(file.name, target, converted);
    }
    const intermediate = new File([pngSource], 'decoded-image.png', {
      type: 'image/png',
    });
    return convertWithFFmpeg(intermediate, target, onProgress, onEngineStatus).then(
      (result) => ({ ...result, filename: createOutputFilename(file.name, target) }),
    );
  }

  return convertWithFFmpeg(file, target, onProgress, onEngineStatus);
}
