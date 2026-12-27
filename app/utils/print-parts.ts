import type { PrintPartDto } from '#shared/types/prints';

export interface PrintDuration {
  hours: number;
  minutes: number;
}
/** Filament from a sliced file that has no matching inventory record. */
export interface MissingFilament {
  vendor: string | null;
  material: string;
  colorHex: string;
  pricePerKg: string | null;
}
export interface PrintFilamentForm {
  filamentId: string;
  spoolId: string | undefined;
  usedGrams: string;
  /** Material and color reported by the slicer, shown to help choose the matching record. */
  slicedAs?: string;
  /** Values for creating the record when the inventory holds no candidate. */
  missing?: MissingFilament;
}

/**
 * Creates the initial hotend rows. An imported duration covers the whole plate, so only the first hotend
 * receives it; the others start at zero and must be completed by the user instead of inflating the total.
 */
export function defaultHotends(componentIds: string[], imported?: PrintDuration) {
  return (componentIds.length ? componentIds : ['']).map((componentId, index) => ({
    componentId,
    ...(imported ? (index === 0 ? imported : { hours: 0, minutes: 0 }) : { hours: 1, minutes: 0 }),
  }));
}

export function createPrintPartForm(part?: PrintPartDto) {
  return {
    key: crypto.randomUUID(),
    bambuLinked: part?.bambuLinked ?? false,
    id: part?.id,
    importedDuration: undefined as PrintDuration | undefined,
    printerId: part?.printerId ?? '',
    buildPlateId: part?.componentUsages.find((entry) => entry.type === 'BUILD_PLATE')?.componentId ?? '',
    hotends: part
      ? part.componentUsages
          .filter((entry) => entry.type === 'HOTEND')
          .map((entry) => ({
            componentId: entry.componentId,
            hours: Math.floor(entry.appliedDurationSeconds / 3600),
            minutes: Math.floor((entry.appliedDurationSeconds % 3600) / 60),
          }))
      : defaultHotends([]),
    otherComponentIds:
      part?.componentUsages.filter((entry) => entry.type === 'OTHER').map((entry) => entry.componentId) ?? [],
    filaments: (part
      ? part.filamentUsages.map((entry) => ({
          filamentId: entry.filamentId,
          spoolId: entry.spoolId ?? undefined,
          usedGrams: entry.usedGrams,
        }))
      : [{ filamentId: '', spoolId: undefined, usedGrams: '1' }]) as PrintFilamentForm[],
  };
}
export type PrintPartForm = ReturnType<typeof createPrintPartForm>;

export function printPartPayload(part: PrintPartForm, spoolManagementEnabled: boolean) {
  return {
    id: part.id,
    printerId: part.printerId,
    buildPlateId: part.buildPlateId,
    hotends: part.hotends.map((entry) => ({
      componentId: entry.componentId,
      durationSeconds: Number(entry.hours) * 3600 + Number(entry.minutes) * 60,
    })),
    otherComponentIds: part.otherComponentIds,
    filaments: part.filaments.map((entry) => ({
      filamentId: entry.filamentId,
      usedGrams: entry.usedGrams,
      ...(spoolManagementEnabled ? { spoolId: entry.spoolId } : {}),
    })),
  };
}
