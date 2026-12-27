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

export function selectProductCodes(texts: string[]): BarcodeReading {
  const codes = [...new Set(texts.map(normalizeBarcode).filter((code) => code !== null))];
  return { codes, otherOnly: !codes.length && texts.length > 0 };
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
  let otherOnly = false;
  try {
    for (const { maxSide, degrees } of PASSES) {
      // A larger pass brings nothing new when the photo itself is small.
      if (maxSide > 1600 && Math.max(bitmap.width, bitmap.height) <= 1600) break;
      // Keep the page responsive between passes.
      await new Promise((resolve) => setTimeout(resolve));
      const pixels = drawPixels(bitmap, maxSide, degrees);
      flattenLighting(pixels);
      const results = await decode(pixels, {
        formats: ['EAN13', 'EAN8', 'UPCA', 'ITF14', 'Code128', 'Code39'],
        binarizer: 'GlobalHistogram',
        tryHarder: true,
        maxNumberOfSymbols: 16,
      });
      const found = selectProductCodes(
        results.filter((result) => result.isValid).map((result) => result.text),
      );
      if (found.codes.length) return found;
      otherOnly ||= found.otherOnly;
    }
  } finally {
    bitmap.close();
  }
  return { codes: [], otherOnly };
}
