import { normalizeBarcode } from '#shared/utils/barcode';
import { flattenLighting } from './flatten-lighting';

export class UnreadableImageError extends Error {}

function drawPixels(bitmap: ImageBitmap, maxSide: number, degrees: number): ImageData {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  const angle = (degrees * Math.PI) / 180;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * Math.cos(angle) + height * Math.sin(angle));
  canvas.height = Math.ceil(width * Math.sin(angle) + height * Math.cos(angle));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new UnreadableImageError();
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(angle);
  context.drawImage(bitmap, -width / 2, -height / 2, width, height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * The reader scans along straight lines, which must cross every bar. Labels often have very low bars, so even a
 * slight tilt breaks that. Steps of 15 degrees keep each code within 7.5 degrees of a line; the reader itself also
 * tries every picture turned by 90 degrees. Phone photos are larger than usually needed, so the full resolution
 * is only used for codes that are small in the picture.
 */
const PASSES = [1600, 3200].flatMap((maxSide) =>
  [0, 15, 75, 30, 60, 45].map((degrees) => ({ maxSide, degrees })),
);

/** `otherOnly` tells a photo of a batch or shipping code apart from one without any readable code. */
export interface BarcodeReading {
  codes: string[];
  otherOnly: boolean;
}

/**
 * A check digit misses every tenth misreading, and a wrong code would be remembered for good. Codes therefore need
 * two matching readings with different settings. If the whole search ends with a single reading, it counts only
 * when nothing contradicts it; otherwise the user chooses by the number printed on the box.
 */
export function selectProductCodes(readings: string[][], finished: boolean): BarcodeReading {
  const votes = new Map<string, number>();
  for (const texts of readings)
    for (const code of new Set(texts.map(normalizeBarcode)))
      if (code) votes.set(code, (votes.get(code) ?? 0) + 1);
  const confirmed = [...votes.keys()].filter((code) => votes.get(code)! > 1);
  const codes = confirmed.length || !finished ? confirmed : [...votes.keys()];
  return { codes, otherOnly: !votes.size && readings.some((texts) => texts.length > 0) };
}

/**
 * Reads the codes in a photo entirely in the browser. The native BarcodeDetector is missing in Safari and
 * Firefox, so the decoder is bundled and only loaded for the first photo.
 */
export async function readBarcodes(file: Blob): Promise<BarcodeReading> {
  const [{ prepareZXingModule, readBarcodes: decode }, { default: wasmUrl }] = await Promise.all([
    import('zxing-wasm/reader'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
    },
  });
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UnreadableImageError();
  }
  const readings: string[][] = [];
  try {
    for (const { maxSide, degrees } of PASSES) {
      // A larger pass brings nothing new when the photo itself is small.
      if (maxSide > 1600 && Math.max(bitmap.width, bitmap.height) <= 1600) break;
      // Keep the page responsive between passes.
      await new Promise((resolve) => setTimeout(resolve));
      const pixels = drawPixels(bitmap, maxSide, degrees);
      flattenLighting(pixels);
      for (const binarizer of ['GlobalHistogram', 'FixedThreshold'] as const) {
        const results = await decode(pixels, {
          formats: ['EAN13', 'EAN8', 'UPCA', 'ITF14', 'Code128', 'Code39'],
          binarizer,
          tryHarder: true,
          // Misreadings usually agree on only two to four lines of the picture.
          minLineCount: 5,
          maxNumberOfSymbols: 16,
        });
        readings.push(results.filter((result) => result.isValid).map((result) => result.text));
      }
      const found = selectProductCodes(readings, false);
      if (found.codes.length) return found;
    }
  } finally {
    bitmap.close();
  }
  return selectProductCodes(readings, true);
}
