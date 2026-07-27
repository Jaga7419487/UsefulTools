export interface RGB {
  r: number;
  g: number;
  b: number;
}

export type ToolMode =
  | 'global-color-remove'
  | 'connected-region-remove'
  | 'base-converter'
  | 'twos-complement'
  | 'file-converter';

export type NumberBase = 'dec' | 'hex' | 'oct' | 'bin';
export type TwosComplementField = 'signed' | 'unsigned' | 'hex' | 'bin';
export type ConversionCategory = 'image' | 'audio' | 'video';
export type ConversionFormat =
  | 'jpeg'
  | 'jfif'
  | 'png'
  | 'tiff'
  | 'heic'
  | 'heif'
  | 'gif'
  | 'webp'
  | 'bmp'
  | 'mp3'
  | 'wav'
  | 'm4a'
  | 'aac'
  | 'ogg'
  | 'flac'
  | 'weba'
  | 'mp4'
  | 'webm'
  | 'mov';
export type ConversionJobStatus =
  | 'ready'
  | 'loading-engine'
  | 'converting'
  | 'completed'
  | 'error';

export interface ConverterState {
  value: bigint | null;
  activeBase: NumberBase | null;
  error: string | null;
}

export interface TwosComplementState {
  value: bigint | null;
  bitWidth: number;
  activeField: TwosComplementField | null;
  error: string | null;
  notice: string | null;
}

export interface RegionSeed {
  jobId: string;
  x: number;
  y: number;
  color: RGB;
}

export interface ImageJob {
  id: string;
  file: File;
  originalUrl: string;
  processedUrl: string | null;
  processedBlob: Blob | null;
}

export interface ConversionJob {
  id: string;
  file: File;
  sourceFormat: ConversionFormat;
  category: ConversionCategory;
  targetFormat: ConversionFormat;
  status: ConversionJobStatus;
  progress: number;
  outputBlob: Blob | null;
  outputUrl: string | null;
  outputFilename: string | null;
  error: string | null;
}

export interface FileConverterState {
  jobs: ConversionJob[];
  uploadError: string | null;
  engineStatus: string | null;
  isBusy: boolean;
}

export interface AppState {
  toolMode: ToolMode;
  jobs: ImageJob[];
  colors: RGB[];
  tolerance: number;
  gapSeal: number;
  seeds: RegionSeed[];
  converter: ConverterState;
  twosComplement: TwosComplementState;
  fileConverter: FileConverterState;
}
