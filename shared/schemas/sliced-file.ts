import Decimal from 'decimal.js';
import { z } from 'zod';
import { canonicalDecimal } from '../utils/decimal';

const slicedFilamentSchema = z.object({
  id: z.coerce.number().int().min(1).max(1000).nullable().catch(null),
  material: z.string().trim().max(64),
  // Bambu Studio and OrcaSlicer write #RRGGBB or #RRGGBBAA; ezPrint stores colors without alpha.
  colorHex: z
    .string()
    .trim()
    .regex(/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i)
    .transform((value) => value.slice(0, 7).toUpperCase())
    .nullable()
    .catch(null),
  usedGrams: z
    .string()
    .trim()
    .regex(/^\d{1,9}(?:\.\d{1,9})?$/)
    .transform((value) => canonicalDecimal(value)),
});

export const slicedPlateSchema = z.object({
  index: z.coerce.number().int().min(1).max(1000),
  durationSeconds: z.coerce.number().positive().max(2147483647).transform(Math.round),
  // The slicer reports 0.00 g for material below its display precision; prints require a positive weight.
  filaments: z
    .array(slicedFilamentSchema)
    .max(64)
    .transform((lines) => lines.filter((line) => new Decimal(line.usedGrams).greaterThan(0)))
    .refine((lines) => lines.length > 0),
});
export const slicedPlatesSchema = z.array(slicedPlateSchema).max(100);

const settingsText = z.string().trim().max(200).catch('');
const settingsList = z.array(z.unknown()).max(1000).catch([]);
export const slicerSettingsSchema = z
  .object({
    printer_model: settingsText,
    filament_type: settingsList,
    filament_vendor: settingsList,
    filament_settings_id: settingsList,
    filament_cost: settingsList,
  })
  .transform((settings) => ({
    printerModel: settings.printer_model || null,
    filaments: settings.filament_type.map((type, index) => {
      const vendor = settingsText.parse(settings.filament_vendor[index]);
      return {
        type: settingsText.parse(type),
        // "Generic" profiles do not name the manufacturer of the material that is actually used.
        vendor: vendor && vendor.toLowerCase() !== 'generic' ? vendor : null,
        profile: settingsText.parse(settings.filament_settings_id[index]),
        // Slicers use 0 for an unknown price.
        pricePerKg: z
          .string()
          .trim()
          .regex(/^\d{1,9}(?:\.\d{1,9})?$/)
          .transform((value) => canonicalDecimal(value))
          .refine((value) => value !== '0')
          .nullable()
          .catch(null)
          .parse(settings.filament_cost[index]),
      };
    }),
  }));

export type SlicedPlate = z.output<typeof slicedPlateSchema>;
export type SlicerSettings = z.output<typeof slicerSettingsSchema>;
export type SlicedFilament = SlicedPlate['filaments'][number];
