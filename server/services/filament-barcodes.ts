import { barcodeAssignmentSchema, barcodeLookupSchema } from '#shared/schemas/master-data';
import type { FilamentBarcodeResult } from '#shared/types/filament-barcodes';
import { databasePathFromUrl } from '../../scripts/database-path';
import { db } from '../utils/db';
import { createFilamentCatalog, FILAMENT_CATALOG_URL } from '../utils/filament-catalog';
import { apiError } from '../utils/http';
import { parseBody } from '../utils/validation';
import { filamentDto } from './master-data';

const findInCatalog = createFilamentCatalog(
  `${databasePathFromUrl()}.filament-catalog.json`,
  // An empty value turns the download off.
  process.env.FILAMENT_CATALOG_URL ?? FILAMENT_CATALOG_URL,
);

export async function lookupFilamentBarcode(query: unknown): Promise<FilamentBarcodeResult> {
  const { code } = parseBody(barcodeLookupSchema, query);
  const saved = await db.filamentBarcode.findUnique({
    where: { code },
    include: { filament: { include: { manufacturer: true } } },
  });
  // The user's own assignment wins, so scanning a known box never waits for the catalog.
  if (saved && !saved.filament.archivedAt)
    return { code, filament: filamentDto(saved.filament), matches: [], catalogAvailable: true };
  const { available, matches } = await findInCatalog(code);
  return { code, filament: null, matches, catalogAvailable: available };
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
