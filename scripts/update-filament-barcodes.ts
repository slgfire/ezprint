import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { isGtin, normalizeBarcode } from '../shared/utils/barcode';

/**
 * Rebuilds the bundled barcode catalog from a local clone of the Open Filament Database:
 * git clone --depth 1 https://github.com/OpenFilamentCollective/open-filament-database
 * pnpm filament-barcodes:update ../open-filament-database
 */
const source = process.argv[2];
if (!source || !existsSync(join(source, 'data')))
  throw new Error('Usage: pnpm filament-barcodes:update <path to open-filament-database>');

const read = (...path: string[]) => {
  const file = join(source, 'data', ...path);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
};
const folders = (...path: string[]) =>
  readdirSync(join(source, 'data', ...path), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

/** Filament names often repeat the brand or omit the base material. */
function materialName(brand: string, material: string, filament: string) {
  let name = filament.trim();
  for (const prefix of [brand, brand.split(' ')[0]!])
    if (name.toLowerCase().startsWith(`${prefix.toLowerCase()} `)) name = name.slice(prefix.length).trim();
  const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  return (plain(name).includes(plain(material)) ? name : `${material} ${name}`).slice(0, 100);
}

const rows = new Map<string, [string, string, string, string, string | null, number]>();
for (const brandId of folders()) {
  const brand = String(read(brandId, 'brand.json').name).trim();
  for (const materialId of folders(brandId))
    for (const filamentId of folders(brandId, materialId)) {
      const filament = read(brandId, materialId, filamentId, 'filament.json');
      for (const variantId of folders(brandId, materialId, filamentId)) {
        const path = [brandId, materialId, filamentId, variantId];
        const variant = read(...path, 'variant.json');
        if (!variant) continue;
        const hex = String([variant.color_hex].flat()[0] ?? '');
        for (const size of read(...path, 'sizes.json') ?? [])
          for (const value of [size.gtin, size.ean]) {
            const text = String(value ?? '').trim();
            if (!isGtin(text) || !(size.filament_weight > 0)) continue;
            const row: [string, string, string, string, string | null, number] = [
              normalizeBarcode(text)!,
              brand,
              materialName(brand, materialId, filament.name),
              String(variant.name).trim().slice(0, 100),
              /^#[0-9a-f]{6}/i.test(hex) ? hex.slice(0, 7).toUpperCase() : null,
              size.filament_weight,
            ];
            rows.set(JSON.stringify(row), row);
          }
      }
    }
}
const revision = execFileSync('git', ['-C', resolve(source), 'rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();
const lines = [...rows.keys()].sort();
// One entry per line keeps later updates reviewable.
writeFileSync(
  resolve('server/assets/filament-barcodes.json'),
  `{"source":"https://github.com/OpenFilamentCollective/open-filament-database","revision":"${revision}","entries":[\n${lines.join(',\n')}\n]}\n`,
);
process.stdout.write(`Wrote ${lines.length} barcode entries.\n`);
