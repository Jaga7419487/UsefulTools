import type { AppState, ImageJob, RGB } from './types';
import { rgbToHex } from './imageProcessor';

export interface UIHandlers {
  onFilesSelected: (files: FileList) => void;
  onClearAll: () => void;
  onAddColor: (color: RGB) => void;
  onRemoveColor: (index: number) => void;
  onToleranceChange: (tolerance: number) => void;
  onEyedropperClick: (jobId: string, clickX: number, clickY: number, displayWidth: number, displayHeight: number) => void;
  onDownload: (jobId: string) => void;
}

export function createApp(root: HTMLElement, handlers: UIHandlers) {
  root.innerHTML = `
    <div class="app">
      <header class="header">
        <h1>Color to Transparent</h1>
        <p class="subtitle">Upload images, pick colors to remove, and download PNGs with transparency.</p>
      </header>
      <div class="layout">
        <aside class="panel controls">
          <section class="section">
            <h2>Upload</h2>
            <div class="dropzone" id="dropzone">
              <p>Drag & drop images here</p>
              <p class="hint">or</p>
              <label class="btn btn-secondary">
                Choose files
                <input type="file" id="file-input" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" multiple hidden />
              </label>
            </div>
            <p class="error" id="upload-error" hidden></p>
            <button type="button" class="btn btn-ghost" id="clear-all" hidden>Clear all</button>
          </section>
          <section class="section">
            <h2>Colors to remove</h2>
            <div class="color-input-row">
              <input type="color" id="color-picker" value="#ffffff" />
              <input type="text" id="hex-input" class="hex-input" value="#ffffff" maxlength="7" spellcheck="false" />
              <button type="button" class="btn btn-secondary" id="add-color">Add</button>
            </div>
            <p class="hint">Click an uploaded thumbnail to sample a color (eyedropper).</p>
            <ul class="swatch-list" id="swatch-list"></ul>
          </section>
          <section class="section">
            <h2>Tolerance</h2>
            <div class="slider-row">
              <input type="range" id="tolerance" min="0" max="100" value="10" />
              <span class="slider-value" id="tolerance-value">10</span>
            </div>
            <p class="hint">Higher values match similar shades (helps with JPEG edges).</p>
          </section>
        </aside>
        <main class="panel results">
          <h2>Preview</h2>
          <div class="empty-state" id="empty-state">
            <p>No images yet. Upload one or more images to get started.</p>
          </div>
          <div class="preview-grid" id="preview-grid" hidden></div>
        </main>
      </div>
    </div>
  `;

  const dropzone = root.querySelector<HTMLElement>('#dropzone')!;
  const fileInput = root.querySelector<HTMLInputElement>('#file-input')!;
  const uploadError = root.querySelector<HTMLElement>('#upload-error')!;
  const clearAllBtn = root.querySelector<HTMLButtonElement>('#clear-all')!;
  const colorPicker = root.querySelector<HTMLInputElement>('#color-picker')!;
  const hexInput = root.querySelector<HTMLInputElement>('#hex-input')!;
  const addColorBtn = root.querySelector<HTMLButtonElement>('#add-color')!;
  const swatchList = root.querySelector<HTMLElement>('#swatch-list')!;
  const toleranceSlider = root.querySelector<HTMLInputElement>('#tolerance')!;
  const toleranceValue = root.querySelector<HTMLElement>('#tolerance-value')!;
  const emptyState = root.querySelector<HTMLElement>('#empty-state')!;
  const previewGrid = root.querySelector<HTMLElement>('#preview-grid')!;

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer?.files.length) handlers.onFilesSelected(e.dataTransfer.files);
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files?.length) handlers.onFilesSelected(fileInput.files);
    fileInput.value = '';
  });

  clearAllBtn.addEventListener('click', handlers.onClearAll);

  colorPicker.addEventListener('input', () => {
    hexInput.value = colorPicker.value;
  });

  hexInput.addEventListener('input', () => {
    const val = hexInput.value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(val)) colorPicker.value = val;
  });

  addColorBtn.addEventListener('click', () => {
    const hex = hexInput.value.trim().startsWith('#') ? hexInput.value.trim() : `#${hexInput.value.trim()}`;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      handlers.onAddColor({ r, g, b });
    }
  });

  toleranceSlider.addEventListener('input', () => {
    const val = Number(toleranceSlider.value);
    toleranceValue.textContent = String(val);
    handlers.onToleranceChange(val);
  });

  return {
    showUploadError(message: string) {
      uploadError.textContent = message;
      uploadError.hidden = !message;
    },
    render(state: AppState) {
      clearAllBtn.hidden = state.jobs.length === 0;
      emptyState.hidden = state.jobs.length > 0;
      previewGrid.hidden = state.jobs.length === 0;

      swatchList.innerHTML = state.colors
        .map(
          (c, i) => `
          <li class="swatch-item">
            <span class="swatch" style="background:${rgbToHex(c)}" title="${rgbToHex(c)}"></span>
            <span class="swatch-hex">${rgbToHex(c)}</span>
            <button type="button" class="swatch-remove" data-index="${i}" aria-label="Remove color">×</button>
          </li>`,
        )
        .join('');

      swatchList.querySelectorAll('.swatch-remove').forEach((btn) => {
        btn.addEventListener('click', () => {
          handlers.onRemoveColor(Number((btn as HTMLElement).dataset.index));
        });
      });

      previewGrid.innerHTML = state.jobs
        .map((job) => renderJobCard(job, state.colors.length > 0))
        .join('');

      state.jobs.forEach((job) => {
        const thumb = previewGrid.querySelector<HTMLImageElement>(`#thumb-${job.id}`);
        if (thumb) {
          thumb.addEventListener('click', (e) => {
            const rect = thumb.getBoundingClientRect();
            handlers.onEyedropperClick(
              job.id,
              e.clientX - rect.left,
              e.clientY - rect.top,
              rect.width,
              rect.height,
            );
          });
        }

        const downloadBtn = previewGrid.querySelector<HTMLButtonElement>(`#download-${job.id}`);
        if (downloadBtn) {
          downloadBtn.disabled = !job.processedBlob;
          downloadBtn.addEventListener('click', () => handlers.onDownload(job.id));
        }
      });
    },
  };
}

function renderJobCard(job: ImageJob, hasColors: boolean): string {
  const baseName = job.file.name.replace(/\.[^.]+$/, '');
  const downloadName = `${baseName}-transparent.png`;
  const processed = job.processedUrl
    ? `<img src="${job.processedUrl}" alt="Processed ${job.file.name}" class="preview-img processed" />`
    : `<div class="preview-placeholder">${hasColors ? 'Processing…' : 'Add a color to preview'}</div>`;

  return `
    <article class="preview-card" data-id="${job.id}">
      <h3 class="preview-name" title="${job.file.name}">${job.file.name}</h3>
      <div class="preview-pair">
        <div class="preview-col">
          <span class="preview-label">Original <span class="eyedropper-hint">(click to sample)</span></span>
          <img id="thumb-${job.id}" src="${job.originalUrl}" alt="Original ${job.file.name}" class="preview-img thumb" />
        </div>
        <div class="preview-col">
          <span class="preview-label">Processed</span>
          ${processed}
        </div>
      </div>
      <button type="button" class="btn btn-primary" id="download-${job.id}" data-filename="${downloadName}" ${job.processedBlob ? '' : 'disabled'}>
        Download PNG
      </button>
    </article>
  `;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
