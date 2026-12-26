import Decimal from 'decimal.js';
import type { SlicedFilament, SlicedPlate } from '#shared/schemas/sliced-file';
import type { MasterDataListItem } from '#shared/types/master-data';
import { canonicalDecimal } from '#shared/utils/decimal';
import type { PrintComponentDefaults } from './print-component-defaults';
import { createPrintPartForm, defaultHotends, type PrintPartForm } from './print-parts';

export interface PrinterSelection extends PrintComponentDefaults {
  printerId: string;
}

/** Returns a filament only when color and material identify exactly one record; otherwise the user chooses. */
export function matchFilament(line: SlicedFilament, filaments: MasterDataListItem[]): string {
  const sliced = line.material.toLowerCase();
  if (!sliced || !line.colorHex) return '';
  const sameColor = filaments.filter((item) => String(item.colorHex).toUpperCase() === line.colorHex);
  const material = (item: MasterDataListItem) => String(item.material).trim().toLowerCase();
  const exact = sameColor.filter((item) => material(item) === sliced);
  // Slicers report the base type, while inventory often names a variant such as "PLA Matte".
  const candidates = exact.length
    ? exact
    : sameColor.filter((item) => material(item).startsWith(`${sliced} `));
  return candidates.length === 1 ? candidates[0]!.id : '';
}

export function createPartFromPlate(
  plate: SlicedPlate,
  filaments: MasterDataListItem[],
  options: { selection?: PrinterSelection; spoolManagementEnabled: boolean },
): PrintPartForm {
  const minutes = Math.max(1, Math.round(plate.durationSeconds / 60));
  const importedDuration = { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
  const lines: PrintPartForm['filaments'] = [];
  for (const line of plate.filaments) {
    const filamentId = matchFilament(line, filaments);
    // Without spools a part may use each filament once, so slots holding the same filament are combined.
    const existing =
      filamentId && !options.spoolManagementEnabled
        ? lines.find((entry) => entry.filamentId === filamentId)
        : undefined;
    if (existing) {
      existing.usedGrams = canonicalDecimal(new Decimal(existing.usedGrams).plus(line.usedGrams));
      continue;
    }
    lines.push({
      filamentId,
      spoolId: undefined,
      usedGrams: line.usedGrams,
      slicedAs: [line.material, line.colorHex].filter(Boolean).join(' · '),
    });
  }
  return {
    ...createPrintPartForm(),
    importedDuration,
    printerId: options.selection?.printerId ?? '',
    buildPlateId: options.selection?.buildPlateId ?? '',
    otherComponentIds: [...(options.selection?.otherComponentIds ?? [])],
    hotends: defaultHotends(options.selection?.hotendIds ?? [], importedDuration),
    filaments: lines,
  };
}
