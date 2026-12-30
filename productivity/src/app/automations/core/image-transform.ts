import type { RasterResponse } from './image.worker';
import { RasterRequest, renderRaster } from './raster';
import { WorkflowError } from './workflow';

export async function transformImage(request: RasterRequest, signal?: AbortSignal): Promise<Blob> {
  signal?.throwIfAborted();
  // Accept raster inputs supported by the browser decoder.
  if (
    !['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'].includes(
      request.image.type,
    )
  ) {
    throw new WorkflowError(
      'image',
      'Choose a supported raster image (PNG, JPEG, WebP, GIF, BMP or AVIF).',
    );
  }
  if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') {
    const image = await renderRaster(request);
    signal?.throwIfAborted();
    return image;
  }
  return new Promise<Blob>((resolve, reject) => {
    const worker = new Worker(new URL('./image.worker', import.meta.url), {
      type: 'module',
    });
    const finish = () => {
      worker.terminate();
      signal?.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      finish();
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', cancel, { once: true });
    worker.onmessage = (event: MessageEvent<RasterResponse>) => {
      finish();
      if ('image' in event.data) resolve(event.data.image);
      else reject(new WorkflowError(event.data.code, event.data.error));
    };
    worker.onerror = () => {
      finish();
      reject(new WorkflowError('image', 'The image worker could not complete the request.'));
    };
    try {
      worker.postMessage(request);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
