import {
  slicedPlatesSchema,
  slicerSettingsSchema,
  type SlicedPlate,
  type SlicerSettings,
} from '#shared/schemas/sliced-file';

export type SlicedFileErrorCode = 'invalid' | 'notSliced';
export class SlicedFileError extends Error {
  constructor(readonly code: SlicedFileErrorCode) {
    super(code);
  }
}

/** Parses the slicing result that Bambu Studio and OrcaSlicer store for every sliced plate. */
export function parseSliceInfo(xml: string): SlicedPlate[] {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.querySelector('parsererror')) throw new SlicedFileError('invalid');
  const plates = [...document.querySelectorAll('plate')].map((plate) => {
    const children = [...plate.children];
    const metadata = (key: string) =>
      children
        .find((child) => child.tagName === 'metadata' && child.getAttribute('key') === key)
        ?.getAttribute('value');
    return {
      index: metadata('index'),
      durationSeconds: metadata('prediction'),
      filaments: children
        .filter((child) => child.tagName === 'filament')
        .map((child) => ({
          id: child.getAttribute('id'),
          material: child.getAttribute('type') ?? '',
          colorHex: child.getAttribute('color'),
          usedGrams: child.getAttribute('used_g') ?? '',
        })),
    };
  });
  if (!plates.length) throw new SlicedFileError('notSliced');
  const result = slicedPlatesSchema.safeParse(plates);
  if (!result.success) throw new SlicedFileError('invalid');
  return result.data;
}

export async function readSliced3mf(file: Blob): Promise<SlicedPlate[]> {
  let xml: string | null;
  try {
    xml = await readZipTextEntry(file, 'Metadata/slice_info.config');
  } catch {
    throw new SlicedFileError('invalid');
  }
  if (xml === null) throw new SlicedFileError('notSliced');
  return parseSliceInfo(xml);
}

/** Printer and filament profiles behind the estimate. They only add hints, so an unreadable entry is no error. */
export async function readSlicerSettings(file: Blob): Promise<SlicerSettings> {
  try {
    const settings = await readZipTextEntry(file, 'Metadata/project_settings.config');
    return slicerSettingsSchema.parse(JSON.parse(settings ?? '{}'));
  } catch {
    return { printerModel: null, filaments: [] };
  }
}

export function printNameFromFile(fileName: string) {
  return fileName
    .replace(/\.3mf$/i, '')
    .replace(/\.gcode$/i, '')
    .trim()
    .slice(0, 200);
}
