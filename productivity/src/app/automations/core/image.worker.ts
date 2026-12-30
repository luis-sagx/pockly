import { RasterRequest, renderRaster } from './raster';
import { WorkflowError } from './workflow';

export type RasterResponse = { image: Blob } | { error: string; code: WorkflowError['code'] };

addEventListener('message', async (event: MessageEvent<RasterRequest>) => {
  try {
    const image = await renderRaster(event.data);
    postMessage({ image } satisfies RasterResponse);
  } catch (error) {
    postMessage({
      error: error instanceof WorkflowError ? error.message : 'Image processing failed.',
      code: error instanceof WorkflowError ? error.code : 'image',
    } satisfies RasterResponse);
  }
});
