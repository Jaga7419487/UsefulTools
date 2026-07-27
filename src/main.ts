import './styles.css';
import type {
  AppState,
  ConversionFormat,
  ConversionJob,
  ImageJob,
  RegionSeed,
  RGB,
  ToolMode,
} from './types';
import {
  isRasterImage,
  loadImageFromFile,
  processImageFile,
  processImageFileConnected,
  samplePixelFromImage,
} from './imageProcessor';
import { parseBase } from './baseConverter';
import { enableCrossOriginIsolation } from './crossOriginIsolation';
import {
  convertFile,
  getDefaultTarget,
  unloadConversionEngine,
  validateConversionFile,
} from './fileConverter';
import { parseTwosComplement, wrapSignedValue } from './twosComplement';
import { createApp, downloadBlob } from './ui';

enableCrossOriginIsolation();

const MAX_UNDO = 50;

type UndoAction =
  | { tool: 'global-color-remove'; type: 'add-color'; color: RGB }
  | { tool: 'global-color-remove'; type: 'remove-color'; color: RGB; index: number }
  | { tool: 'connected-region-remove'; type: 'add-seed'; seed: RegionSeed }
  | { tool: 'connected-region-remove'; type: 'clear-seeds'; seeds: RegionSeed[] };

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

function clearProcessed(jobs: ImageJob[]) {
  jobs.forEach((job) => {
    if (job.processedUrl) URL.revokeObjectURL(job.processedUrl);
    job.processedUrl = null;
    job.processedBlob = null;
  });
}

function cloneSeed(seed: RegionSeed): RegionSeed {
  return { jobId: seed.jobId, x: seed.x, y: seed.y, color: { ...seed.color } };
}

const state: AppState = {
  toolMode: 'global-color-remove',
  jobs: [],
  colors: [],
  tolerance: 10,
  gapSeal: 0,
  seeds: [],
  converter: {
    value: null,
    activeBase: null,
    error: null,
  },
  twosComplement: {
    value: null,
    bitWidth: 8,
    activeField: null,
    error: null,
    notice: null,
  },
  fileConverter: {
    jobs: [],
    uploadError: null,
    engineStatus: null,
    isBusy: false,
  },
};

const undoStack: UndoAction[] = [];

let processTimer: ReturnType<typeof setTimeout> | null = null;
let processing = false;
let pendingProcess = false;

function pushUndo(action: UndoAction) {
  undoStack.push(action);
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}

function undoLastMove() {
  for (let i = undoStack.length - 1; i >= 0; i--) {
    if (undoStack[i].tool !== state.toolMode) continue;
    const action = undoStack.splice(i, 1)[0];

    if (action.tool === 'global-color-remove') {
      if (action.type === 'add-color') {
        const idx = state.colors.findLastIndex((c) => colorsEqual(c, action.color));
        if (idx >= 0) state.colors.splice(idx, 1);
      } else {
        state.colors.splice(action.index, 0, action.color);
      }
    } else if (action.type === 'add-seed') {
      const idx = state.seeds.findLastIndex(
        (s) =>
          s.jobId === action.seed.jobId &&
          s.x === action.seed.x &&
          s.y === action.seed.y &&
          colorsEqual(s.color, action.seed.color),
      );
      if (idx >= 0) state.seeds.splice(idx, 1);
    } else {
      state.seeds = action.seeds.map(cloneSeed);
    }

    scheduleProcess();
    ui.render(state);
    return;
  }
}

function clearConversionJobs() {
  state.fileConverter.jobs.forEach((job) => {
    if (job.outputUrl) URL.revokeObjectURL(job.outputUrl);
  });
  state.fileConverter.jobs = [];
  state.fileConverter.uploadError = null;
  state.fileConverter.engineStatus = null;
  state.fileConverter.isBusy = false;
  unloadConversionEngine();
}

function clearConversionOutput(job: ConversionJob) {
  if (job.outputUrl) URL.revokeObjectURL(job.outputUrl);
  job.outputBlob = null;
  job.outputUrl = null;
  job.outputFilename = null;
  job.progress = 0;
  job.error = null;
  job.status = 'ready';
}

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
    state.seeds = [];
    undoStack.length = 0;
    ui.showUploadError('');
    ui.render(state);
  },

  onToolModeChange(mode: ToolMode) {
    if (state.toolMode === mode) return;
    if (state.toolMode === 'file-converter') {
      unloadConversionEngine();
      state.fileConverter.engineStatus = null;
    }
    state.toolMode = mode;
    if (
      mode !== 'base-converter' &&
      mode !== 'twos-complement' &&
      mode !== 'file-converter'
    ) {
      clearProcessed(state.jobs);
      scheduleProcess();
    }
    ui.render(state);
  },

  onAddColor(color) {
    if (state.colors.some((c) => colorsEqual(c, color))) return;
    state.colors.push(color);
    pushUndo({ tool: 'global-color-remove', type: 'add-color', color: { ...color } });
    scheduleProcess();
    ui.render(state);
  },

  onRemoveColor(index) {
    const [removed] = state.colors.splice(index, 1);
    if (!removed) return;
    pushUndo({
      tool: 'global-color-remove',
      type: 'remove-color',
      color: { ...removed },
      index,
    });
    scheduleProcess();
    ui.render(state);
  },

  onToleranceChange(tolerance) {
    state.tolerance = tolerance;
    scheduleProcess();
  },

  onGapSealChange(gapSeal) {
    state.gapSeal = gapSeal;
    scheduleProcess();
  },

  onClearSeeds() {
    if (state.seeds.length === 0) return;
    pushUndo({
      tool: 'connected-region-remove',
      type: 'clear-seeds',
      seeds: state.seeds.map(cloneSeed),
    });
    state.seeds = [];
    clearProcessed(state.jobs);
    scheduleProcess();
    ui.render(state);
  },

  onConverterInput(base, text) {
    state.converter.activeBase = base;
    try {
      state.converter.value = parseBase(text, base);
      state.converter.error = null;
    } catch (error) {
      state.converter.error = error instanceof Error ? error.message : 'Enter a valid integer.';
    }
    ui.render(state);
  },

  onTwosComplementInput(field, text) {
    state.twosComplement.activeField = field;
    state.twosComplement.notice = null;
    try {
      state.twosComplement.value = parseTwosComplement(text, field, state.twosComplement.bitWidth);
      state.twosComplement.error = null;
    } catch (error) {
      state.twosComplement.error = error instanceof Error ? error.message : 'Enter a valid value.';
    }
    ui.render(state);
  },

  onTwosComplementBitWidthChange(bitWidth) {
    if (!Number.isInteger(bitWidth) || bitWidth < 2 || bitWidth > 256) return;

    const previous = state.twosComplement.value;
    const wrapped = previous === null ? null : wrapSignedValue(previous, bitWidth);
    state.twosComplement.bitWidth = bitWidth;
    state.twosComplement.value = wrapped;
    state.twosComplement.activeField = null;
    state.twosComplement.error = null;
    state.twosComplement.notice =
      previous !== null && wrapped !== previous
        ? `Value wrapped to ${wrapped} to fit ${bitWidth} bits.`
        : null;
    ui.render(state);
  },

  onConversionFilesSelected(files) {
    const errors: string[] = [];
    const jobs: ConversionJob[] = [];

    Array.from(files).forEach((file) => {
      try {
        const source = validateConversionFile(file);
        jobs.push({
          id: generateId(),
          file,
          sourceFormat: source.extension,
          category: source.category,
          targetFormat: getDefaultTarget(source.extension),
          status: 'ready',
          progress: 0,
          outputBlob: null,
          outputUrl: null,
          outputFilename: null,
          error: null,
        });
      } catch (error) {
        errors.push(error instanceof Error ? error.message : `${file.name} is not supported.`);
      }
    });

    state.fileConverter.uploadError = errors.length > 0 ? errors.join(' ') : null;
    state.fileConverter.jobs.push(...jobs);
    ui.render(state);
  },

  onConversionTargetChange(jobId, target: ConversionFormat) {
    if (state.fileConverter.isBusy) return;
    const job = state.fileConverter.jobs.find((candidate) => candidate.id === jobId);
    if (!job) return;
    clearConversionOutput(job);
    job.targetFormat = target;
    ui.render(state);
  },

  async onConvertFile(jobId) {
    if (state.fileConverter.isBusy) return;
    const job = state.fileConverter.jobs.find((candidate) => candidate.id === jobId);
    if (!job) return;

    clearConversionOutput(job);
    state.fileConverter.isBusy = true;
    state.fileConverter.engineStatus = 'Starting conversion…';
    job.status = 'converting';
    job.progress = 0;
    ui.render(state);

    let lastProgressRender = 0;
    try {
      const result = await convertFile(
        job.file,
        job.targetFormat,
        (progress) => {
          job.status = 'converting';
          job.progress = progress;
          const now = performance.now();
          if (progress >= 1 || now - lastProgressRender > 100) {
            lastProgressRender = now;
            ui.render(state);
          }
        },
        (message) => {
          state.fileConverter.engineStatus = message;
          if (/loading the local conversion engine/i.test(message)) {
            job.status = 'loading-engine';
          } else if (job.status === 'loading-engine') {
            job.status = 'converting';
          }
          ui.render(state);
        },
      );
      job.outputBlob = result.blob;
      job.outputUrl = URL.createObjectURL(result.blob);
      job.outputFilename = result.filename;
      job.progress = 1;
      job.status = 'completed';
      job.error = null;
      state.fileConverter.engineStatus = null;
    } catch (error) {
      job.status = 'error';
      job.error = error instanceof Error ? error.message : 'Conversion failed.';
      job.progress = 0;
      state.fileConverter.engineStatus = null;
    } finally {
      state.fileConverter.isBusy = false;
      ui.render(state);
    }
  },

  onDownloadConversion(jobId) {
    const job = state.fileConverter.jobs.find((candidate) => candidate.id === jobId);
    if (!job?.outputBlob || !job.outputFilename) return;
    downloadBlob(job.outputBlob, job.outputFilename);
  },

  onRemoveConversion(jobId) {
    if (state.fileConverter.isBusy) return;
    const index = state.fileConverter.jobs.findIndex((candidate) => candidate.id === jobId);
    if (index < 0) return;
    const [job] = state.fileConverter.jobs.splice(index, 1);
    if (job.outputUrl) URL.revokeObjectURL(job.outputUrl);
    ui.render(state);
  },

  onClearConversions() {
    if (state.fileConverter.isBusy) return;
    clearConversionJobs();
    ui.render(state);
  },

  async onImageClick(jobId, clickX, clickY, displayWidth, displayHeight) {
    const job = state.jobs.find((j) => j.id === jobId);
    if (!job) return;
    try {
      const img = await loadImageFromFile(job.file);
      const sampled = samplePixelFromImage(img, clickX, clickY, displayWidth, displayHeight);

      if (state.toolMode === 'connected-region-remove') {
        const seed: RegionSeed = {
          jobId,
          x: sampled.x,
          y: sampled.y,
          color: sampled.color,
        };
        state.seeds.push(seed);
        pushUndo({ tool: 'connected-region-remove', type: 'add-seed', seed: cloneSeed(seed) });
        scheduleProcess();
        ui.render(state);
        return;
      }

      if (!state.colors.some((c) => colorsEqual(c, sampled.color))) {
        state.colors.push(sampled.color);
        pushUndo({
          tool: 'global-color-remove',
          type: 'add-color',
          color: { ...sampled.color },
        });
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

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey || e.altKey) return;
  if (isEditableTarget(e.target)) return;
  e.preventDefault();
  undoLastMove();
});

function scheduleProcess() {
  if (processTimer) clearTimeout(processTimer);
  processTimer = setTimeout(() => void runProcessAll(), 150);
}

async function runProcessAll() {
  if (
    state.toolMode === 'base-converter' ||
    state.toolMode === 'twos-complement' ||
    state.toolMode === 'file-converter'
  ) {
    return;
  }

  if (processing) {
    pendingProcess = true;
    return;
  }

  if (state.toolMode === 'global-color-remove') {
    if (state.colors.length === 0) {
      clearProcessed(state.jobs);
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
  } else {
    const jobsWithSeeds = new Set(state.seeds.map((s) => s.jobId));
    if (jobsWithSeeds.size === 0) {
      clearProcessed(state.jobs);
      ui.render(state);
      return;
    }

    processing = true;
    ui.render(state);

    for (const job of state.jobs) {
      const jobSeeds = state.seeds.filter((s) => s.jobId === job.id);
      if (jobSeeds.length === 0) {
        if (job.processedUrl) URL.revokeObjectURL(job.processedUrl);
        job.processedUrl = null;
        job.processedBlob = null;
        continue;
      }
      try {
        const blob = await processImageFileConnected(
          job.file,
          jobSeeds,
          state.tolerance,
          state.gapSeal,
        );
        if (job.processedUrl) URL.revokeObjectURL(job.processedUrl);
        job.processedBlob = blob;
        job.processedUrl = URL.createObjectURL(blob);
      } catch {
        job.processedBlob = null;
        job.processedUrl = null;
      }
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
