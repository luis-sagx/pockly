export const MAX_BACKGROUND_PIXELS = 4_194_304;

/** Clears matching edge-connected pixels in place and preserves enclosed details. */
export function removeSolidBackground(
  { width, height, data }: Pick<ImageData, 'width' | 'height' | 'data'>,
  tolerance: number,
): void {
  const pixelCount = width * height;
  const limit = tolerance * tolerance;
  const corners = [0, width - 1, pixelCount - width, pixelCount - 1].filter(
    (pixel) => data[pixel * 4 + 3] > 0,
  );
  if (!corners.length) return;

  function distance(pixel: number, reference: number): number {
    const offset = pixel * 4;
    const origin = reference * 4;
    return (
      (data[offset] - data[origin]) ** 2 +
      (data[offset + 1] - data[origin + 1]) ** 2 +
      (data[offset + 2] - data[origin + 2]) ** 2
    );
  }

  let color = corners[0];
  let bestMatches = 0;
  for (const candidate of corners) {
    const matches = corners.filter((corner) => distance(corner, candidate) <= limit).length;
    if (matches > bestMatches) {
      color = candidate;
      bestMatches = matches;
    }
  }

  const visited = new Uint8Array(pixelCount);
  const queue = new Uint32Array(pixelCount);
  let end = 0;
  function enqueue(pixel: number): void {
    if (visited[pixel]) return;
    visited[pixel] = 1;
    const alpha = pixel * 4 + 3;
    if (data[alpha] !== 0 && distance(pixel, color) > limit) return;
    data[alpha] = 0;
    queue[end++] = pixel;
  }

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue(pixelCount - width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }
  for (let head = 0; head < end; head++) {
    const pixel = queue[head];
    const x = pixel % width;
    if (x > 0) enqueue(pixel - 1);
    if (x < width - 1) enqueue(pixel + 1);
    if (pixel >= width) enqueue(pixel - width);
    if (pixel < pixelCount - width) enqueue(pixel + width);
  }
}
