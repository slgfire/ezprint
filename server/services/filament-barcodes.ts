import { barcodeAssignmentSchema, barcodeLookupSchema } from '#shared/schemas/master-data';
import type { FilamentBarcodeMatch, FilamentBarcodeResult } from '#shared/types/filament-barcodes';
import { db } from '../utils/db';
import { apiError } from '../utils/http';
import { parseBody } from '../utils/validation';
import { filamentDto } from './master-data';

type Entry = [
  code: string,
  brand: string,
  material: string,
  color: string,
  hex: string | null,
  grams: number,
];
let catalog: Promise<Map<string, FilamentBarcodeMatch[]>> | undefined;

/** The catalog is bundled, so a lookup neither needs internet access nor reveals what the user owns. */
async function readCatalog() {
  const data = await useStorage('assets:server').getItem<{ entries: Entry[] }>('filament-barcodes.json');
  if (!data) throw new Error('The bundled filament barcode catalog is missing');
  const result = new Map<string, FilamentBarcodeMatch[]>();
  for (const [code, manufacturer, material, colorName, colorHex, grams] of data.entries) {
    const matches = result.get(code) ?? [];
    matches.push({ manufacturer, material, colorName, colorHex, netWeightGrams: String(grams) });
    result.set(code, matches);
  }
  return result;
}

export async function lookupFilamentBarcode(query: unknown): Promise<FilamentBarcodeResult> {
  const { code } = parseBody(barcodeLookupSchema, query);
  catalog ??= readCatalog().catch((reason) => {
    catalog = undefined;
    throw reason;
  });
  const [matches, saved] = await Promise.all([
    catalog,
    db.filamentBarcode.findUnique({
      where: { code },
      include: { filament: { include: { manufacturer: true } } },
    }),
  ]);
  return {
    code,
    filament: saved && !saved.filament.archivedAt ? filamentDto(saved.filament) : null,
    matches: matches.get(code) ?? [],
  };
}

/** Assigning a known code again moves it, which is how a wrong assignment is corrected. */
export async function assignFilamentBarcode(input: unknown) {
  const { code, filamentId } = parseBody(barcodeAssignmentSchema, input);
  const filament = await db.filament.findFirst({
    where: { id: filamentId, archivedAt: null },
    include: { manufacturer: true },
  });
  if (!filament) apiError(422, 'INVALID_FILAMENT', 'errors.invalidFilament');
  await db.filamentBarcode.upsert({
    where: { code },
    create: { code, filamentId },
    update: { filamentId },
  });
  return { code, filament: filamentDto(filament) };
}
