import './styles.css';
import type { AppState, ImageJob, RGB } from './types';
import {
  isRasterImage,
  loadImageFromFile,
  processImageFile,
  sampleColorFromImage,
} from './imageProcessor';
import { createApp, downloadBlob } from './ui';

function generateId(): string {
  return crypto.randomUUID();
}

function colorsEqual(a: RGB, b: RGB): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b;
}

function revokeJobUrls(job: ImageJob) {
  URL.revokeObjectURL(job.originalUrl);
  if (job.processedUrl) URL.revokeObjectURL(job.processedUrl);
}

const state: AppState = {
  jobs: [],
  colors: [],
  tolerance: 10,
};

let processTimer: ReturnType<typeof setTimeout> | null = null;
let processing = false;
let pendingProcess = false;

const ui = createApp(document.querySelector<HTMLElement>('#app')!, {
  onFilesSelected(files) {
    const errors: string[] = [];
    const newJobs: ImageJob[] = [];

    Array.from(files).forEach((file) => {
      if (!isRasterImage(file)) {
        errors.push(`${file.name} is not a supported raster image.`);
        return;
      }
      newJobs.push({
        id: generateId(),
        file,
        originalUrl: URL.createObjectURL(file),
        processedUrl: null,
        processedBlob: null,
      });
    });

    ui.showUploadError(errors.join(' '));
    state.jobs.push(...newJobs);
    scheduleProcess();
    ui.render(state);
  },

  onClearAll() {
    state.jobs.forEach(revokeJobUrls);
    state.jobs = [];
    ui.showUploadError('');
    ui.render(state);
  },

  onAddColor(color) {
    if (state.colors.some((c) => colorsEqual(c, color))) return;
    state.colors.push(color);
    scheduleProcess();
    ui.render(state);
  },

  onRemoveColor(index) {
    state.colors.splice(index, 1);
    scheduleProcess();
    ui.render(state);
  },

  onToleranceChange(tolerance) {
    state.tolerance = tolerance;
    scheduleProcess();
  },

  async onEyedropperClick(jobId, clickX, clickY, displayWidth, displayHeight) {
    const job = state.jobs.find((j) => j.id === jobId);
    if (!job) return;
    try {
      const img = await loadImageFromFile(job.file);
      const color = sampleColorFromImage(img, clickX, clickY, displayWidth, displayHeight);
      if (!state.colors.some((c) => colorsEqual(c, color))) {
        state.colors.push(color);
        scheduleProcess();
        ui.render(state);
      }
    } catch {
      ui.showUploadError('Could not sample color from image.');
    }
  },

  onDownload(jobId) {
    const job = state.jobs.find((j) => j.id === jobId);
    if (!job?.processedBlob) return;
    const baseName = job.file.name.replace(/\.[^.]+$/, '');
    downloadBlob(job.processedBlob, `${baseName}-transparent.png`);
  },
});

function scheduleProcess() {
  if (processTimer) clearTimeout(processTimer);
  processTimer = setTimeout(() => void runProcessAll(), 150);
}

async function runProcessAll() {
  if (processing) {
    pendingProcess = true;
    return;
  }

  if (state.colors.length === 0) {
    state.jobs.forEach((job) => {
      if (job.processedUrl) URL.revokeObjectURL(job.processedUrl);
      job.processedUrl = null;
      job.processedBlob = null;
    });
    ui.render(state);
    return;
  }

  processing = true;
  ui.render(state);

  for (const job of state.jobs) {
    try {
      const blob = await processImageFile(job.file, state.colors, state.tolerance);
      if (job.processedUrl) URL.revokeObjectURL(job.processedUrl);
      job.processedBlob = blob;
      job.processedUrl = URL.createObjectURL(blob);
    } catch {
      job.processedBlob = null;
      job.processedUrl = null;
    }
  }

  processing = false;
  ui.render(state);

  if (pendingProcess) {
    pendingProcess = false;
    scheduleProcess();
  }
}

ui.render(state);
