type CodecOperation = 'decode-to-png' | 'encode-heic';
type CodecSource = 'heic' | 'png';

interface CodecResponse {
  id: string;
  data?: ArrayBuffer;
  error?: string;
}

interface PendingRequest {
  resolve: (data: ArrayBuffer) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
const pending = new Map<string, PendingRequest>();

function getWorker(): Worker {
  if (worker) return worker;

  worker = new Worker(new URL('./heicCodec.worker.ts', import.meta.url), {
    type: 'module',
  });
  worker.addEventListener('message', (event: MessageEvent<CodecResponse>) => {
    const request = pending.get(event.data.id);
    if (!request) return;
    pending.delete(event.data.id);
    if (event.data.error) {
      request.reject(new Error(event.data.error));
    } else if (event.data.data) {
      request.resolve(event.data.data);
    } else {
      request.reject(new Error('The HEIC codec returned no data.'));
    }
  });
  worker.addEventListener('error', (event) => {
    const error = new Error(event.message || 'The HEIC image worker stopped unexpectedly.');
    pending.forEach((request) => request.reject(error));
    pending.clear();
    worker?.terminate();
    worker = null;
  });
  return worker;
}

async function runCodec(
  file: Blob,
  operation: CodecOperation,
  source: CodecSource,
): Promise<ArrayBuffer> {
  const id = crypto.randomUUID();
  const data = await file.arrayBuffer();
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, operation, source, data }, [data]);
  });
}

export async function decodeHeicToPng(file: Blob): Promise<Blob> {
  return new Blob([await runCodec(file, 'decode-to-png', 'heic')], {
    type: 'image/png',
  });
}

export async function encodePngToHeic(file: Blob): Promise<Blob> {
  return new Blob([await runCodec(file, 'encode-heic', 'png')], {
    type: 'image/heic',
  });
}

export function unloadHeicCodec() {
  worker?.terminate();
  worker = null;
  const error = new Error('HEIC conversion was cancelled.');
  pending.forEach((request) => request.reject(error));
  pending.clear();
}
