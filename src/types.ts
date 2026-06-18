export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface ImageJob {
  id: string;
  file: File;
  originalUrl: string;
  processedUrl: string | null;
  processedBlob: Blob | null;
}

export interface AppState {
  jobs: ImageJob[];
  colors: RGB[];
  tolerance: number;
}
