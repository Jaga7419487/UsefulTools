import type {
  AppState,
  ConversionFormat,
  ConversionJob,
  ImageJob,
  NumberBase,
  RGB,
  ToolMode,
  TwosComplementField,
} from './types';
import { formatBase } from './baseConverter';
import { getFormatsForCategory } from './fileConverter';
import { rgbToHex } from './imageProcessor';
import {
  formatTwosComplement,
  getSignedRange,
  getUnsignedValue,
} from './twosComplement';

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
  onTwosComplementInput: (field: TwosComplementField, text: string) => void;
  onTwosComplementBitWidthChange: (bitWidth: number) => void;
  onConversionFilesSelected: (files: FileList) => void;
  onConversionTargetChange: (jobId: string, target: ConversionFormat) => void;
  onConvertFile: (jobId: string) => void;
  onDownloadConversion: (jobId: string) => void;
  onRemoveConversion: (jobId: string) => void;
  onClearConversions: () => void;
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
            <option value="twos-complement">Two's complement</option>
            <option value="file-converter">File converter</option>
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
      <main class="panel converter-panel twos-panel" id="twos-complement-panel" hidden>
        <div class="converter-heading">
          <span class="eyebrow">Signed integer encoding</span>
          <h2>Two's complement converter</h2>
          <p>Enter a signed value or decode a fixed-width bit pattern.</p>
        </div>
        <section class="bit-width-section" aria-labelledby="bit-width-label">
          <div class="bit-width-heading">
            <div>
              <span class="control-label" id="bit-width-label">Bit width</span>
              <span class="bit-range" id="twos-range"></span>
            </div>
            <label class="custom-width">
              <span>Custom</span>
              <input type="number" id="twos-custom-width" min="2" max="256" step="1" value="8" aria-label="Custom bit width" />
              <span>bits</span>
            </label>
          </div>
          <div class="width-presets" aria-label="Common bit widths">
            ${[8, 16, 32, 64].map((width) => `<button type="button" class="width-preset" data-width="${width}">${width}-bit</button>`).join('')}
          </div>
        </section>
        <div class="converter-fields twos-fields">
          ${renderTwosComplementRow('signed', 'DEC', 'Signed decimal', '-42')}
          ${renderTwosComplementRow('unsigned', 'UDEC', 'Unsigned storage', '214')}
          ${renderTwosComplementRow('hex', 'HEX', 'Hex bit pattern', 'D6')}
          ${renderTwosComplementRow('bin', 'BIN', 'Binary bit pattern', '11010110')}
        </div>
        <section class="bit-inspector" id="bit-inspector" hidden aria-live="polite">
          <div class="bit-inspector-heading">
            <span class="control-label">Stored bits</span>
            <span class="sign-summary" id="twos-sign-summary"></span>
          </div>
          <div class="bit-strip" id="twos-bit-strip" aria-label="Stored bit pattern"></div>
          <p class="twos-formula" id="twos-formula"></p>
        </section>
        <p class="converter-message" id="twos-message" aria-live="polite">
          Binary and hex are decoded using the selected width. Spaces, underscores, 0b, and 0x are accepted.
        </p>
      </main>
      <main class="panel converter-panel file-converter-panel" id="file-converter-panel" hidden>
        <div class="converter-heading">
          <span class="eyebrow">Private, local conversion</span>
          <h2>File converter</h2>
          <p>Convert images, audio, and video without uploading files to a server.</p>
        </div>
        <section class="file-upload-section" aria-labelledby="file-upload-heading">
          <h3 id="file-upload-heading">Choose files</h3>
          <div class="dropzone file-dropzone" id="conversion-dropzone">
            <p>Drag & drop files here</p>
            <p class="hint">Up to 100 MB per file</p>
            <label class="btn btn-secondary">
              Choose files
              <input
                type="file"
                id="conversion-file-input"
                accept=".jpeg,.jpg,.jfif,.png,.tiff,.tif,.heic,.heif,.gif,.webp,.bmp,.mp3,.wav,.m4a,.aac,.ogg,.flac,.weba,.mp4,.webm,.mov"
                multiple
                hidden
              />
            </label>
          </div>
          <p class="error" id="conversion-upload-error" hidden></p>
          <div class="conversion-toolbar">
            <p class="hint">MIDI is not supported. GIF animation is preserved for GIF/WebP targets; animated WebP exports its first frame.</p>
            <button type="button" class="btn btn-ghost" id="clear-conversions" hidden>Clear all</button>
          </div>
        </section>
        <p class="engine-status" id="conversion-engine-status" aria-live="polite"></p>
        <div class="conversion-empty" id="conversion-empty">
          <p>Add files to choose an output format.</p>
          <div class="format-summary">
            <span><strong>Images</strong> JPEG, JFIF, PNG, TIFF, HEIC, HEIF, GIF, WebP, BMP</span>
            <span><strong>Audio</strong> MP3, WAV, M4A, AAC, OGG, FLAC, WebA</span>
            <span><strong>Video</strong> MP4, WebM, MOV</span>
          </div>
        </div>
        <div class="conversion-jobs" id="conversion-jobs" hidden></div>
      </main>
    </div>
  `;

  const subtitle = root.querySelector<HTMLElement>('#subtitle')!;
  const imageLayout = root.querySelector<HTMLElement>('#image-layout')!;
  const converterPanel = root.querySelector<HTMLElement>('#converter-panel')!;
  const converterMessage = root.querySelector<HTMLElement>('#converter-message')!;
  const converterInputs = Array.from(converterPanel.querySelectorAll<HTMLInputElement>('.converter-input'));
  const converterCopyButtons = Array.from(converterPanel.querySelectorAll<HTMLButtonElement>('.converter-copy'));
  const twosPanel = root.querySelector<HTMLElement>('#twos-complement-panel')!;
  const twosMessage = root.querySelector<HTMLElement>('#twos-message')!;
  const twosRange = root.querySelector<HTMLElement>('#twos-range')!;
  const twosCustomWidth = root.querySelector<HTMLInputElement>('#twos-custom-width')!;
  const widthPresetButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.width-preset'));
  const twosInputs = Array.from(twosPanel.querySelectorAll<HTMLInputElement>('.twos-input'));
  const twosCopyButtons = Array.from(twosPanel.querySelectorAll<HTMLButtonElement>('.twos-copy'));
  const bitInspector = root.querySelector<HTMLElement>('#bit-inspector')!;
  const twosBitStrip = root.querySelector<HTMLElement>('#twos-bit-strip')!;
  const twosSignSummary = root.querySelector<HTMLElement>('#twos-sign-summary')!;
  const twosFormula = root.querySelector<HTMLElement>('#twos-formula')!;
  const fileConverterPanel = root.querySelector<HTMLElement>('#file-converter-panel')!;
  const conversionDropzone = root.querySelector<HTMLElement>('#conversion-dropzone')!;
  const conversionFileInput = root.querySelector<HTMLInputElement>('#conversion-file-input')!;
  const conversionUploadError = root.querySelector<HTMLElement>('#conversion-upload-error')!;
  const clearConversionsBtn = root.querySelector<HTMLButtonElement>('#clear-conversions')!;
  const conversionEngineStatus = root.querySelector<HTMLElement>('#conversion-engine-status')!;
  const conversionEmpty = root.querySelector<HTMLElement>('#conversion-empty')!;
  const conversionJobs = root.querySelector<HTMLElement>('#conversion-jobs')!;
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

  conversionDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    conversionDropzone.classList.add('dragover');
  });
  conversionDropzone.addEventListener('dragleave', () => {
    conversionDropzone.classList.remove('dragover');
  });
  conversionDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    conversionDropzone.classList.remove('dragover');
    if (e.dataTransfer?.files.length) {
      handlers.onConversionFilesSelected(e.dataTransfer.files);
    }
  });
  conversionFileInput.addEventListener('change', () => {
    if (conversionFileInput.files?.length) {
      handlers.onConversionFilesSelected(conversionFileInput.files);
    }
    conversionFileInput.value = '';
  });
  clearConversionsBtn.addEventListener('click', handlers.onClearConversions);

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
      const input = converterPanel.querySelector<HTMLInputElement>(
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

  twosInputs.forEach((input) => {
    input.addEventListener('input', () => {
      handlers.onTwosComplementInput(
        input.dataset.field as TwosComplementField,
        input.value,
      );
    });
  });

  widthPresetButtons.forEach((button) => {
    button.addEventListener('click', () => {
      handlers.onTwosComplementBitWidthChange(Number(button.dataset.width));
    });
  });

  twosCustomWidth.addEventListener('change', () => {
    const bitWidth = Number(twosCustomWidth.value);
    if (Number.isInteger(bitWidth) && bitWidth >= 2 && bitWidth <= 256) {
      handlers.onTwosComplementBitWidthChange(bitWidth);
    } else {
      twosCustomWidth.reportValidity();
    }
  });

  twosCopyButtons.forEach((button) => {
    button.addEventListener('click', async () => {
      const input = twosPanel.querySelector<HTMLInputElement>(
        `.twos-input[data-field="${button.dataset.field}"]`,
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
      const isTwosComplement = state.toolMode === 'twos-complement';
      const isFileConverter = state.toolMode === 'file-converter';
      const isStandaloneTool = isConverter || isTwosComplement || isFileConverter;

      toolModeSelect.value = state.toolMode;
      toolModeSelect.disabled = state.fileConverter.isBusy;
      imageLayout.hidden = isStandaloneTool;
      converterPanel.hidden = !isConverter;
      twosPanel.hidden = !isTwosComplement;
      fileConverterPanel.hidden = !isFileConverter;
      subtitle.textContent = isConverter
        ? 'Convert integers between decimal, hexadecimal, octal, and binary.'
        : isTwosComplement
          ? 'Encode signed integers and decode fixed-width two’s complement values.'
          : isFileConverter
            ? 'Convert common image, audio, and video formats entirely in your browser.'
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

      const twos = state.twosComplement;
      const { min, max } = getSignedRange(twos.bitWidth);
      twosRange.textContent = `Signed range: ${min} to ${max}`;
      twosCustomWidth.value = String(twos.bitWidth);
      widthPresetButtons.forEach((button) => {
        const isSelected = Number(button.dataset.width) === twos.bitWidth;
        button.classList.toggle('selected', isSelected);
        button.setAttribute('aria-pressed', String(isSelected));
      });

      twosInputs.forEach((input) => {
        const field = input.dataset.field as TwosComplementField;
        if (field !== twos.activeField) {
          input.value =
            twos.value === null ? '' : formatTwosComplement(twos.value, field, twos.bitWidth);
        }
        const isInvalid = field === twos.activeField && twos.error !== null;
        input.classList.toggle('invalid', isInvalid);
        input.setAttribute('aria-invalid', String(isInvalid));
      });
      twosCopyButtons.forEach((button) => {
        const field = button.dataset.field as TwosComplementField;
        const input = twosPanel.querySelector<HTMLInputElement>(
          `.twos-input[data-field="${field}"]`,
        );
        const isInvalid = field === twos.activeField && twos.error !== null;
        button.disabled = !input?.value || isInvalid;
      });

      const defaultTwosMessage =
        'Binary and hex are decoded using the selected width. Spaces, underscores, 0b, and 0x are accepted.';
      twosMessage.textContent = twos.error ?? twos.notice ?? defaultTwosMessage;
      twosMessage.classList.toggle('error', twos.error !== null);

      bitInspector.hidden = twos.value === null;
      if (twos.value !== null) {
        const raw = getUnsignedValue(twos.value, twos.bitWidth);
        const bits = formatTwosComplement(twos.value, 'bin', twos.bitWidth);
        twosBitStrip.innerHTML = renderBitStrip(bits);
        twosSignSummary.textContent =
          twos.value < 0n
            ? 'Negative · sign bit 1'
            : twos.value === 0n
              ? 'Zero · sign bit 0'
              : 'Positive · sign bit 0';
        twosFormula.textContent =
          twos.value < 0n
            ? `${raw} = 2^${twos.bitWidth} + (${twos.value})`
            : `${raw} is stored directly; the sign bit stays 0.`;
      }

      conversionUploadError.textContent = state.fileConverter.uploadError ?? '';
      conversionUploadError.hidden = state.fileConverter.uploadError === null;
      conversionEngineStatus.textContent = state.fileConverter.engineStatus ?? '';
      conversionEngineStatus.hidden = state.fileConverter.engineStatus === null;
      clearConversionsBtn.hidden = state.fileConverter.jobs.length === 0;
      clearConversionsBtn.disabled = state.fileConverter.isBusy;
      conversionEmpty.hidden = state.fileConverter.jobs.length > 0;
      conversionJobs.hidden = state.fileConverter.jobs.length === 0;
      conversionJobs.innerHTML = state.fileConverter.jobs
        .map((job) => renderConversionJob(job, state.fileConverter.isBusy))
        .join('');

      conversionJobs.querySelectorAll<HTMLSelectElement>('.conversion-target').forEach((select) => {
        select.addEventListener('change', () => {
          handlers.onConversionTargetChange(
            select.dataset.jobId!,
            select.value as ConversionFormat,
          );
        });
      });
      conversionJobs.querySelectorAll<HTMLButtonElement>('.conversion-run').forEach((button) => {
        button.addEventListener('click', () => handlers.onConvertFile(button.dataset.jobId!));
      });
      conversionJobs.querySelectorAll<HTMLButtonElement>('.conversion-download').forEach((button) => {
        button.addEventListener('click', () => {
          handlers.onDownloadConversion(button.dataset.jobId!);
        });
      });
      conversionJobs.querySelectorAll<HTMLButtonElement>('.conversion-remove').forEach((button) => {
        button.addEventListener('click', () => handlers.onRemoveConversion(button.dataset.jobId!));
      });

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

function renderTwosComplementRow(
  field: TwosComplementField,
  shortLabel: string,
  label: string,
  placeholder: string,
): string {
  return `
    <div class="converter-row">
      <label class="base-badge" for="twos-${field}">
        <span>${shortLabel}</span>
        <small>${label}</small>
      </label>
      <input
        type="text"
        id="twos-${field}"
        class="converter-input twos-input"
        data-field="${field}"
        placeholder="${placeholder}"
        inputmode="${field === 'signed' || field === 'unsigned' ? 'numeric' : 'text'}"
        autocomplete="off"
        spellcheck="false"
      />
      <button type="button" class="btn btn-ghost converter-copy twos-copy" data-field="${field}">Copy</button>
    </div>
  `;
}

function renderBitStrip(bits: string): string {
  const firstGroupSize = bits.length % 4 || 4;
  const groups: string[] = [];
  let cursor = 0;

  while (cursor < bits.length) {
    const size = cursor === 0 ? firstGroupSize : 4;
    const group = bits
      .slice(cursor, cursor + size)
      .split('')
      .map((bit, index) => {
        const isSignBit = cursor === 0 && index === 0;
        return `<span class="bit${isSignBit ? ' sign-bit' : ''}">${bit}</span>`;
      })
      .join('');
    groups.push(`<span class="bit-group">${group}</span>`);
    cursor += size;
  }

  return groups.join('');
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

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderConversionJob(job: ConversionJob, isBusy: boolean): string {
  const targets = getFormatsForCategory(job.category)
    .map(
      (format) =>
        `<option value="${format.extension}" ${format.extension === job.targetFormat ? 'selected' : ''}>${format.label}</option>`,
    )
    .join('');
  const isWorking = job.status === 'loading-engine' || job.status === 'converting';
  const status =
    job.status === 'loading-engine'
      ? 'Loading conversion engine…'
      : job.status === 'converting'
        ? `Converting… ${Math.round(job.progress * 100)}%`
        : job.status === 'completed' && job.outputBlob
          ? `Ready · ${formatFileSize(job.outputBlob.size)}`
          : job.status === 'error'
            ? job.error ?? 'Conversion failed.'
            : `${formatFileSize(job.file.size)} source file`;
  const gifToStatic =
    job.sourceFormat === 'gif' &&
    job.targetFormat !== 'gif' &&
    job.targetFormat !== 'webp';
  const webpAnimationNotice = job.sourceFormat === 'webp';

  return `
    <article class="conversion-job">
      <div class="conversion-job-heading">
        <div class="conversion-file-name">
          <strong title="${escapeHtml(job.file.name)}">${escapeHtml(job.file.name)}</strong>
          <span>${job.category} · ${job.sourceFormat.toUpperCase()}</span>
        </div>
        <button
          type="button"
          class="conversion-remove"
          data-job-id="${job.id}"
          aria-label="Remove ${escapeHtml(job.file.name)}"
          ${isBusy ? 'disabled' : ''}
        >×</button>
      </div>
      <div class="conversion-controls">
        <span class="conversion-source">${job.sourceFormat.toUpperCase()}</span>
        <span class="conversion-arrow" aria-hidden="true">→</span>
        <label>
          <span class="sr-only">Output format for ${escapeHtml(job.file.name)}</span>
          <select
            class="conversion-target"
            data-job-id="${job.id}"
            ${isBusy ? 'disabled' : ''}
          >${targets}</select>
        </label>
      </div>
      ${gifToStatic ? '<p class="conversion-warning">Only the first GIF frame will be exported.</p>' : ''}
      ${webpAnimationNotice ? '<p class="conversion-warning">If this WebP is animated, only its first frame will be exported.</p>' : ''}
      <div class="conversion-progress" ${isWorking ? '' : 'hidden'}>
        <span style="width:${Math.max(3, job.progress * 100)}%"></span>
      </div>
      <p class="conversion-status${job.status === 'error' ? ' error' : ''}" aria-live="polite">${escapeHtml(status)}</p>
      <div class="conversion-actions">
        <button
          type="button"
          class="btn btn-primary conversion-run"
          data-job-id="${job.id}"
          ${isBusy ? 'disabled' : ''}
        >${job.status === 'completed' ? 'Convert again' : 'Convert'}</button>
        <button
          type="button"
          class="btn btn-secondary conversion-download"
          data-job-id="${job.id}"
          ${job.status === 'completed' ? '' : 'hidden'}
        >Download ${job.targetFormat.toUpperCase()}</button>
      </div>
    </article>
  `;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
