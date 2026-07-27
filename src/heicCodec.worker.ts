import * as heic from 'icodec/heic';
import heicDecoderURL from 'icodec/heic-dec.wasm?url';
import heicEncoderURL from 'icodec/heic-enc.wasm?url';

interface CodecRequest {
  id: string;
  operation: 'decode-to-png' | 'encode-heic';
  source: 'heic' | 'png';
  data: ArrayBuffer;
}

interface CodecResponse {
  id: string;
  data?: ArrayBuffer;
  error?: string;
}

interface WorkerScope {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<CodecRequest>) => void,
  ) => void;
  postMessage: (message: CodecResponse, transfer?: Transferable[]) => void;
}

const workerScope = globalThis as unknown as WorkerScope;
const codecGlobal = globalThis as unknown as {
  _icodec_ImageData: (
    data: Uint8ClampedArray,
    width: number,
    height: number,
    depth: number,
  ) => ImageData | {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    depth: number;
  };
};

codecGlobal._icodec_ImageData = (data, width, height, depth) => {
  if (depth === 8) {
    return Object.assign(
      new ImageData(new Uint8ClampedArray(data), width, height),
      { depth },
    );
  }
  return { data, width, height, depth };
};

async function decodePng(data: ArrayBuffer): Promise<ImageData> {
  const bitmap = await createImageBitmap(new Blob([data], { type: 'image/png' }));
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable in the image worker.');
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

async function decodeHeic(data: ArrayBuffer): Promise<ImageData> {
  await heic.loadDecoder(heicDecoderURL);
  const decoded = heic.decode(data) as ImageData & { depth?: number };
  if (decoded.depth && decoded.depth !== 8) {
    const source = new Uint16Array(
      decoded.data.buffer,
      decoded.data.byteOffset,
      decoded.data.byteLength / 2,
    );
    const output = new Uint8ClampedArray(decoded.width * decoded.height * 4);
    const maxValue = (1 << decoded.depth) - 1;
    for (let index = 0; index < output.length; index++) {
      output[index] = (source[index] / maxValue) * 255 + 0.5;
    }
    return new ImageData(output, decoded.width, decoded.height);
  }
  return decoded;
}

async function imageDataToPng(image: ImageData): Promise<ArrayBuffer> {
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable in the image worker.');
  context.putImageData(image, 0, 0);
  return (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer();
}

workerScope.addEventListener('message', (event) => {
  const { id, operation, source, data } = event.data;
  void (async () => {
    try {
      const image = source === 'heic' ? await decodeHeic(data) : await decodePng(data);
      let output: ArrayBuffer;
      if (operation === 'decode-to-png') {
        output = await imageDataToPng(image);
      } else {
        if (!globalThis.crossOriginIsolated) {
          throw new Error(
            'HEIC encoding requires cross-origin isolation. Reload the page and try again.',
          );
        }
        await heic.loadEncoder(heicEncoderURL);
        const encoded = heic.encode(
          {
            data: image.data,
            width: image.width,
            height: image.height,
            depth: 8,
          },
          { quality: 80, preset: 'ultrafast' },
        );
        output = new Uint8Array(encoded).buffer as ArrayBuffer;
      }
      workerScope.postMessage({ id, data: output }, [output]);
    } catch (error) {
      workerScope.postMessage({
        id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  })();
});
