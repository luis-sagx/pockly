import { MAX_BACKGROUND_PIXELS, removeSolidBackground } from './solid-background';
import { WorkflowError } from './workflow';

export type ImageFormat = 'image/png' | 'image/jpeg' | 'image/webp';

export interface RasterRequest {
  image: Blob;
  format: ImageFormat;
  width?: number;
  height?: number;
  removeBackgroundTolerance?: number;
}

// Bound canvas and bitmap work before stretching or encoding high-resolution sources.
const MAX_PIXELS = 16_777_216;
const MAX_DIMENSION = 8192;

export async function renderRaster(request: RasterRequest): Promise<Blob> {
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(request.image);
  } catch {
    throw new WorkflowError('image', 'The browser could not decode this raster image.');
  }
  try {
    const width = request.width ?? source.width;
    const height = request.height ?? source.height;
    if (
      source.width > MAX_DIMENSION ||
      source.height > MAX_DIMENSION ||
      source.width * source.height > MAX_PIXELS ||
      width > MAX_DIMENSION ||
      height > MAX_DIMENSION ||
      width * height > MAX_PIXELS
    ) {
      throw new WorkflowError('image-size', 'This image is too large to process.');
    }
    const tolerance = request.removeBackgroundTolerance;
    if (tolerance !== undefined && width * height > MAX_BACKGROUND_PIXELS) {
      throw new WorkflowError('image-size', 'Solid background removal accepts up to 4 megapixels.');
    }
    const canvas =
      typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d');
    if (!context) throw new WorkflowError('image', 'Canvas is unavailable in this browser.');
    context.imageSmoothingQuality = 'high';
    if (request.format === 'image/jpeg') {
      context.fillStyle = '#fff';
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(source, 0, 0, width, height);
    if (tolerance !== undefined) {
      const pixels = context.getImageData(0, 0, width, height);
      removeSolidBackground(pixels, tolerance);
      context.putImageData(pixels, 0, 0);
    }
    const result = await ('convertToBlob' in canvas
      ? canvas.convertToBlob({ type: request.format, quality: 0.92 })
      : new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, request.format, 0.92)));
    if (!result || result.type !== request.format) {
      throw new WorkflowError(
        'image-format',
        'This browser cannot write the selected image format.',
      );
    }
    return result;
  } finally {
    source.close();
  }
}
