export interface RGB {
  r: number;
  g: number;
  b: number;
}

export type ToolMode = 'global-color-remove' | 'connected-region-remove' | 'base-converter';

export type NumberBase = 'dec' | 'hex' | 'oct' | 'bin';

export interface ConverterState {
  value: bigint | null;
  activeBase: NumberBase | null;
  error: string | null;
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

export interface AppState {
  toolMode: ToolMode;
  jobs: ImageJob[];
  colors: RGB[];
  tolerance: number;
  gapSeal: number;
  seeds: RegionSeed[];
  converter: ConverterState;
}
