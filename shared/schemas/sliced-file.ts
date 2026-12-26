import Decimal from 'decimal.js';
import { z } from 'zod';
import { canonicalDecimal } from '../utils/decimal';

const slicedFilamentSchema = z.object({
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

export const slicedPrinterModelSchema = z.string().trim().min(1).max(200);

export type SlicedPlate = z.output<typeof slicedPlateSchema>;
export type SlicedFilament = SlicedPlate['filaments'][number];
