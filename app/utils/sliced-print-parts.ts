import Decimal from 'decimal.js';
import type { SlicedFilament, SlicedPlate, SlicerSettings } from '#shared/schemas/sliced-file';
import type { MasterDataListItem } from '#shared/types/master-data';
import { canonicalDecimal } from '#shared/utils/decimal';
import type { PrintComponentDefaults } from './print-component-defaults';
import { createPrintPartForm, defaultHotends, type MissingFilament, type PrintPartForm } from './print-parts';

export interface PrinterSelection extends PrintComponentDefaults {
  printerId: string;
}

type SlicerProfile = SlicerSettings['filaments'][number];

/** Settings are listed by filament number; a differing type means they do not describe this line. */
function profileFor(line: SlicedFilament, settings: SlicerProfile[]) {
  const profile = line.id === null ? undefined : settings[line.id - 1];
  return profile?.type.toLowerCase() === line.material.toLowerCase() ? profile : undefined;
}

/**
 * Turns a vendor profile such as "Bambu PLA Matte @BBL P1P" into "PLA Matte". Names in any other form,
 * for example those of personal profiles, say nothing reliable, so the base type is kept.
 */
function materialName(line: SlicedFilament, profile?: SlicerProfile) {
  const name = (profile?.profile.split('@')[0] ?? '').trim().toLowerCase();
  const vendor = (profile?.vendor ?? 'Generic').toLowerCase();
  const material = line.material.toLowerCase();
  const prefix = [vendor, vendor.split(' ')[0]!].find((entry) => name.startsWith(`${entry} ${material} `));
  if (!profile || !prefix) return line.material;
  return `${line.material} ${profile.profile
    .split('@')[0]!
    .trim()
    .slice(prefix.length + material.length + 2)
    .trim()}`.slice(0, 100);
}

function filamentCandidates(line: SlicedFilament, filaments: MasterDataListItem[], name = line.material) {
  const sliced = line.material.toLowerCase();
  if (!sliced || !line.colorHex) return [];
  const sameColor = filaments.filter((item) => String(item.colorHex).toUpperCase() === line.colorHex);
  const material = (item: MasterDataListItem) => String(item.material).trim().toLowerCase();
  const variant = sameColor.filter((item) => material(item) === name.toLowerCase());
  if (variant.length) return variant;
  const exact = sameColor.filter((item) => material(item) === sliced);
  // Without a known variant, an inventory record such as "PLA Matte" is still a candidate for "PLA".
  if (exact.length || name !== line.material) return exact;
  return sameColor.filter((item) => material(item).startsWith(`${sliced} `));
}

/** Returns a filament only when color and material identify exactly one record; otherwise the user chooses. */
export function matchFilament(line: SlicedFilament, filaments: MasterDataListItem[], name?: string): string {
  const candidates = filamentCandidates(line, filaments, name);
  return candidates.length === 1 ? candidates[0]!.id : '';
}

function sameFilament(first: MissingFilament | undefined, second: MissingFilament) {
  return (
    first?.vendor === second.vendor &&
    first.material === second.material &&
    first.colorHex === second.colorHex
  );
}

/** Selects a newly created filament in every imported line that was waiting for it. */
export function assignCreatedFilament(parts: PrintPartForm[], missing: MissingFilament, filamentId: string) {
  for (const line of parts.flatMap((part) => part.filaments))
    if (!line.filamentId && sameFilament(line.missing, missing)) line.filamentId = filamentId;
}

export function createPartFromPlate(
  plate: SlicedPlate,
  filaments: MasterDataListItem[],
  options: { selection?: PrinterSelection; settings?: SlicerProfile[]; spoolManagementEnabled: boolean },
): PrintPartForm {
  const minutes = Math.max(1, Math.round(plate.durationSeconds / 60));
  const importedDuration = { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
  const lines: PrintPartForm['filaments'] = [];
  for (const line of plate.filaments) {
    const profile = profileFor(line, options.settings ?? []);
    const material = materialName(line, profile);
    const filamentId = matchFilament(line, filaments, material);
    const missing =
      line.material && line.colorHex && !filamentCandidates(line, filaments, material).length
        ? {
            vendor: profile?.vendor ?? null,
            material,
            colorHex: line.colorHex,
            pricePerKg: profile?.pricePerKg ?? null,
          }
        : undefined;
    // Without spools a part may use each filament once, so slots holding the same filament are combined.
    const existing =
      (filamentId || missing) && !options.spoolManagementEnabled
        ? lines.find((entry) =>
            missing ? sameFilament(entry.missing, missing) : entry.filamentId === filamentId,
          )
        : undefined;
    if (existing) {
      existing.usedGrams = canonicalDecimal(new Decimal(existing.usedGrams).plus(line.usedGrams));
      continue;
    }
    lines.push({
      filamentId,
      spoolId: undefined,
      usedGrams: line.usedGrams,
      slicedAs: [profile?.vendor, material, line.colorHex].filter(Boolean).join(' · '),
      missing,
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
