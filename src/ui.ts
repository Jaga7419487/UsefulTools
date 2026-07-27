import type { AppState, ImageJob, NumberBase, RGB, ToolMode } from './types';
import { formatBase } from './baseConverter';
import { rgbToHex } from './imageProcessor';

export interface UIHandlers {
  onFilesSelected: (files: FileList) => void;
  onClearAll: () => void;
  onToolModeChange: (mode: ToolMode) => void;
  onAddColor: (color: RGB) => void;
  onRemoveColor: (index: number) => void;
  onToleranceChange: (tolerance: number) => void;
  onGapSealChange: (gapSeal: number) => void;
  onClearSeeds: () => void;
  onConverterInput: (base: NumberBase, text: string) => void;
  onImageClick: (jobId: string, clickX: number, clickY: number, displayWidth: number, displayHeight: number) => void;
  onDownload: (jobId: string) => void;
}

export function createApp(root: HTMLElement, handlers: UIHandlers) {
  root.innerHTML = `
    <div class="app">
      <header class="header">
        <div class="header-text">
          <h1>Useful Tools</h1>
          <p class="subtitle" id="subtitle">Pick a tool, process images in your browser, and download PNGs.</p>
        </div>
        <div class="header-tool">
          <label for="tool-mode" class="tool-label">Tool</label>
          <select id="tool-mode" class="tool-select">
            <option value="global-color-remove">Global color remove</option>
            <option value="connected-region-remove">Connected region remove</option>
            <option value="base-converter">DEC / HEX / OCT / BIN</option>
          </select>
        </div>
      </header>
      <div class="layout" id="image-layout">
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
          <section class="section" id="global-colors-section">
            <h2>Colors to remove</h2>
            <div class="color-input-row">
              <input type="color" id="color-picker" value="#ffffff" />
              <input type="text" id="hex-input" class="hex-input" value="#ffffff" maxlength="7" spellcheck="false" />
              <button type="button" class="btn btn-secondary" id="add-color">Add</button>
            </div>
            <p class="hint">Click an uploaded thumbnail to sample a color (eyedropper). Ctrl+Z undoes the last color change.</p>
            <ul class="swatch-list" id="swatch-list"></ul>
          </section>
          <section class="section" id="connected-seeds-section" hidden>
            <h2>Region selection</h2>
            <p class="hint">Click an original preview to select a starting pixel. Multiple clicks add regions (OR). Ctrl+Z undoes the last seed.</p>
            <ul class="swatch-list" id="seed-list"></ul>
            <button type="button" class="btn btn-ghost" id="clear-seeds" hidden>Clear seeds</button>
          </section>
          <section class="section">
            <h2>Tolerance</h2>
            <div class="slider-row">
              <input type="range" id="tolerance" min="0" max="100" value="10" />
              <span class="slider-value" id="tolerance-value">10</span>
            </div>
            <p class="hint">Higher values match similar shades (helps with JPEG edges).</p>
          </section>
          <section class="section" id="gap-seal-section" hidden>
            <h2>Gap seal</h2>
            <div class="slider-row">
              <input type="range" id="gap-seal" min="0" max="8" value="0" />
              <span class="slider-value" id="gap-seal-value">0</span>
            </div>
            <p class="hint">Break thin same-color bridges so separated areas stay separate.</p>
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
      <main class="panel converter-panel" id="converter-panel" hidden>
        <div class="converter-heading">
          <h2>Number base converter</h2>
          <p>Edit any field and the others update instantly.</p>
        </div>
        <div class="converter-fields">
          ${renderConverterRow('dec', 'DEC', 'Decimal', '255')}
          ${renderConverterRow('hex', 'HEX', 'Hexadecimal', 'FF')}
          ${renderConverterRow('oct', 'OCT', 'Octal', '377')}
          ${renderConverterRow('bin', 'BIN', 'Binary', '11111111')}
        </div>
        <p class="converter-message" id="converter-message" aria-live="polite">
          Non-negative integers only. Prefixes 0x, 0o, and 0b are accepted.
        </p>
      </main>
    </div>
  `;

  const subtitle = root.querySelector<HTMLElement>('#subtitle')!;
  const imageLayout = root.querySelector<HTMLElement>('#image-layout')!;
  const converterPanel = root.querySelector<HTMLElement>('#converter-panel')!;
  const converterMessage = root.querySelector<HTMLElement>('#converter-message')!;
  const converterInputs = Array.from(root.querySelectorAll<HTMLInputElement>('.converter-input'));
  const converterCopyButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.converter-copy'));
  const dropzone = root.querySelector<HTMLElement>('#dropzone')!;
  const fileInput = root.querySelector<HTMLInputElement>('#file-input')!;
  const uploadError = root.querySelector<HTMLElement>('#upload-error')!;
  const clearAllBtn = root.querySelector<HTMLButtonElement>('#clear-all')!;
  const toolModeSelect = root.querySelector<HTMLSelectElement>('#tool-mode')!;
  const globalColorsSection = root.querySelector<HTMLElement>('#global-colors-section')!;
  const connectedSeedsSection = root.querySelector<HTMLElement>('#connected-seeds-section')!;
  const gapSealSection = root.querySelector<HTMLElement>('#gap-seal-section')!;
  const colorPicker = root.querySelector<HTMLInputElement>('#color-picker')!;
  const hexInput = root.querySelector<HTMLInputElement>('#hex-input')!;
  const addColorBtn = root.querySelector<HTMLButtonElement>('#add-color')!;
  const swatchList = root.querySelector<HTMLElement>('#swatch-list')!;
  const seedList = root.querySelector<HTMLElement>('#seed-list')!;
  const clearSeedsBtn = root.querySelector<HTMLButtonElement>('#clear-seeds')!;
  const toleranceSlider = root.querySelector<HTMLInputElement>('#tolerance')!;
  const toleranceValue = root.querySelector<HTMLElement>('#tolerance-value')!;
  const gapSealSlider = root.querySelector<HTMLInputElement>('#gap-seal')!;
  const gapSealValue = root.querySelector<HTMLElement>('#gap-seal-value')!;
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

  toolModeSelect.addEventListener('change', () => {
    handlers.onToolModeChange(toolModeSelect.value as ToolMode);
  });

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

  clearSeedsBtn.addEventListener('click', handlers.onClearSeeds);

  toleranceSlider.addEventListener('input', () => {
    const val = Number(toleranceSlider.value);
    toleranceValue.textContent = String(val);
    handlers.onToleranceChange(val);
  });

  gapSealSlider.addEventListener('input', () => {
    const val = Number(gapSealSlider.value);
    gapSealValue.textContent = String(val);
    handlers.onGapSealChange(val);
  });

  converterInputs.forEach((input) => {
    input.addEventListener('input', () => {
      handlers.onConverterInput(input.dataset.base as NumberBase, input.value);
    });
  });

  converterCopyButtons.forEach((button) => {
    button.addEventListener('click', async () => {
      const input = root.querySelector<HTMLInputElement>(
        `.converter-input[data-base="${button.dataset.base}"]`,
      );
      if (!input?.value) return;

      try {
        await navigator.clipboard.writeText(input.value);
        showCopyFeedback(button, 'Copied');
      } catch {
        showCopyFeedback(button, 'Copy failed');
      }
    });
  });

  return {
    showUploadError(message: string) {
      uploadError.textContent = message;
      uploadError.hidden = !message;
    },
    render(state: AppState) {
      const isConnected = state.toolMode === 'connected-region-remove';
      const isConverter = state.toolMode === 'base-converter';

      toolModeSelect.value = state.toolMode;
      imageLayout.hidden = isConverter;
      converterPanel.hidden = !isConverter;
      subtitle.textContent = isConverter
        ? 'Convert integers between decimal, hexadecimal, octal, and binary.'
        : 'Pick a tool, process images in your browser, and download PNGs.';
      globalColorsSection.hidden = isConnected;
      connectedSeedsSection.hidden = !isConnected;
      gapSealSection.hidden = !isConnected;

      converterInputs.forEach((input) => {
        const base = input.dataset.base as NumberBase;
        if (base !== state.converter.activeBase) {
          input.value = state.converter.value === null ? '' : formatBase(state.converter.value, base);
        }
        const isInvalid = base === state.converter.activeBase && state.converter.error !== null;
        input.classList.toggle('invalid', isInvalid);
        input.setAttribute('aria-invalid', String(isInvalid));
      });
      converterCopyButtons.forEach((button) => {
        const input = root.querySelector<HTMLInputElement>(
          `.converter-input[data-base="${button.dataset.base}"]`,
        );
        button.disabled = !input?.value;
      });
      converterMessage.textContent =
        state.converter.error ?? 'Non-negative integers only. Prefixes 0x, 0o, and 0b are accepted.';
      converterMessage.classList.toggle('error', state.converter.error !== null);

      clearAllBtn.hidden = state.jobs.length === 0;
      emptyState.hidden = state.jobs.length > 0;
      previewGrid.hidden = state.jobs.length === 0;

      toleranceSlider.value = String(state.tolerance);
      toleranceValue.textContent = String(state.tolerance);
      gapSealSlider.value = String(state.gapSeal);
      gapSealValue.textContent = String(state.gapSeal);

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

      const jobNameById = new Map(state.jobs.map((j) => [j.id, j.file.name]));
      seedList.innerHTML = state.seeds
        .map((seed) => {
          const name = jobNameById.get(seed.jobId) ?? 'image';
          return `
          <li class="swatch-item">
            <span class="swatch" style="background:${rgbToHex(seed.color)}" title="${rgbToHex(seed.color)}"></span>
            <span class="swatch-hex">${rgbToHex(seed.color)} <span class="seed-meta">@ ${seed.x},${seed.y} · ${escapeHtml(name)}</span></span>
          </li>`;
        })
        .join('');

      clearSeedsBtn.hidden = state.seeds.length === 0;

      const clickHint = isConnected ? '(click to select region)' : '(click to sample)';
      const hasInput = isConnected ? state.seeds.length > 0 : state.colors.length > 0;

      previewGrid.innerHTML = state.jobs
        .map((job) => {
          const jobSeeds = state.seeds.filter((s) => s.jobId === job.id);
          return renderJobCard(job, hasInput, clickHint, isConnected, jobSeeds.length);
        })
        .join('');

      state.jobs.forEach((job) => {
        const thumb = previewGrid.querySelector<HTMLImageElement>(`#thumb-${job.id}`);
        if (thumb) {
          thumb.addEventListener('click', (e) => {
            const rect = thumb.getBoundingClientRect();
            handlers.onImageClick(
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

function renderConverterRow(base: NumberBase, shortLabel: string, label: string, placeholder: string): string {
  return `
    <div class="converter-row">
      <label class="base-badge" for="converter-${base}">
        <span>${shortLabel}</span>
        <small>${label}</small>
      </label>
      <input
        type="text"
        id="converter-${base}"
        class="converter-input"
        data-base="${base}"
        placeholder="${placeholder}"
        inputmode="${base === 'dec' ? 'numeric' : 'text'}"
        autocomplete="off"
        spellcheck="false"
      />
      <button type="button" class="btn btn-ghost converter-copy" data-base="${base}">Copy</button>
    </div>
  `;
}

function showCopyFeedback(button: HTMLButtonElement, message: string) {
  button.textContent = message;
  window.setTimeout(() => {
    button.textContent = 'Copy';
  }, 1200);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderJobCard(
  job: ImageJob,
  hasInput: boolean,
  clickHint: string,
  isConnected: boolean,
  seedCount: number,
): string {
  const baseName = job.file.name.replace(/\.[^.]+$/, '');
  const downloadName = `${baseName}-transparent.png`;
  let placeholderText = 'Add a color to preview';
  if (isConnected) {
    placeholderText = seedCount > 0 ? 'Processing…' : 'Click original to select a region';
  } else if (hasInput) {
    placeholderText = 'Processing…';
  }

  const processed = job.processedUrl
    ? `<img src="${job.processedUrl}" alt="Processed ${job.file.name}" class="preview-img processed" />`
    : `<div class="preview-placeholder">${placeholderText}</div>`;

  return `
    <article class="preview-card" data-id="${job.id}">
      <h3 class="preview-name" title="${job.file.name}">${job.file.name}</h3>
      <div class="preview-pair">
        <div class="preview-col">
          <span class="preview-label">Original <span class="eyedropper-hint">${clickHint}</span></span>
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
