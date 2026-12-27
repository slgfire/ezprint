/**
 * Evens out the brightness of a photo in place. Barcode readers pick one threshold per image line, which fails
 * when a white label shares the line with brown cardboard or a shadow. Every pixel is therefore compared with
 * the average of its surroundings; the result is gray, with 127 as the border between bar and gap.
 */
export function flattenLighting({ data, width, height }: ImageData) {
  const gray = new Uint8Array(width * height);
  // Sums of all pixels above and left of a position give any window average in constant time.
  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      gray[at] = data[at * 4]! * 0.299 + data[at * 4 + 1]! * 0.587 + data[at * 4 + 2]! * 0.114;
      row += gray[at]!;
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1]! + row;
    }
  }
  const radius = Math.max(8, Math.round(Math.max(width, height) / 32));
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius) * (width + 1);
    const bottom = Math.min(height, y + radius) * (width + 1);
    const rows = (bottom - top) / (width + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius);
      const sum = sums[bottom + right]! - sums[bottom + left]! - sums[top + right]! + sums[top + left]!;
      const average = sum / (rows * (right - left)) || 1;
      const at = y * width + x;
      const value = Math.min(255, (gray[at]! / average) * 140);
      data[at * 4] = data[at * 4 + 1] = data[at * 4 + 2] = value;
    }
  }
}
