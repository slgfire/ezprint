import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import type { FilamentBarcodeMatch } from '#shared/types/filament-barcodes';
import { normalizeBarcode } from '#shared/utils/barcode';

/** Daily export of the Open Filament Database: every brand, filament, color, and size in one file. */
export const FILAMENT_CATALOG_URL = 'https://api.openfilamentdatabase.org/json/all.json.gz';
const MAX_AGE = 24 * 60 * 60 * 1000;
const RETRY_AFTER = 10 * 60 * 1000;
const TIMEOUT = 30_000;
const MAX_BYTES = 200 * 1024 * 1024;

type Row = Record<string, unknown>;
type Entries = Record<string, FilamentBarcodeMatch[]>;
interface StoredCatalog {
  source: string;
  etag: string | null;
  checkedAt: number;
  entries: Entries;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 100) : '');

/** Filament names often repeat the brand or omit the base material. */
function materialName(brand: string, material: string, filament: string) {
  let name = filament;
  for (const prefix of [brand, brand.split(' ')[0]!])
    if (name.toLowerCase().startsWith(`${prefix.toLowerCase()} `)) name = name.slice(prefix.length).trim();
  const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  return (plain(name).includes(plain(material)) ? name : `${material} ${name}`).slice(0, 100);
}

/** Keeps only what a lookup needs and drops incomplete records and invalid codes. */
export function buildFilamentCatalog(data: unknown): Entries {
  const tables = data as Record<string, Row[] | undefined>;
  const byId = (name: string) => new Map((tables[name] ?? []).map((row) => [row.id, row]));
  const [brands, filaments, variants] = [byId('brands'), byId('filaments'), byId('variants')];
  const entries = new Map<string, Map<string, FilamentBarcodeMatch>>();
  for (const size of tables.sizes ?? []) {
    const code = normalizeBarcode(String(size.gtin ?? ''));
    const variant = variants.get(size.variant_id);
    const filament = filaments.get(variant?.filament_id);
    const manufacturer = text(brands.get(filament?.brand_id)?.name);
    const [material, colorName, name] = [text(filament?.material), text(variant?.name), text(filament?.name)];
    const grams = Number(size.filament_weight);
    if (!code || !manufacturer || !material || !colorName || !(grams > 0)) continue;
    const hex = text(variant?.color_hex).toUpperCase();
    const match = {
      manufacturer,
      material: materialName(manufacturer, material, name),
      colorName,
      colorHex: /^#[0-9A-F]{6}$/.test(hex) ? hex : null,
      netWeightGrams: String(grams),
    };
    const matches = entries.get(code) ?? new Map<string, FilamentBarcodeMatch>();
    entries.set(code, matches.set(JSON.stringify(match), match));
  }
  return Object.fromEntries([...entries].map(([code, matches]) => [code, [...matches.values()]]));
}

async function download(url: string, etag: string | null) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'ezprint', ...(etag ? { 'If-None-Match': etag } : {}) },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (response.status === 304) return null;
  if (!response.ok) throw new Error(`The filament catalog answered with status ${response.status}`);
  let body = Buffer.from(await response.arrayBuffer());
  // Some servers already decompress the file in transit.
  if (body[0] === 0x1f && body[1] === 0x8b)
    body = Buffer.from(await promisify(gunzip)(body, { maxOutputLength: MAX_BYTES }));
  const entries = buildFilamentCatalog(JSON.parse(body.toString('utf8')));
  if (!Object.keys(entries).length) throw new Error('The filament catalog contains no barcodes');
  return { entries, etag: response.headers.get('etag') };
}

/**
 * Keeps a local copy of the catalog and refreshes it at most once a day, only when somebody looks up a barcode.
 * Looking up codes locally keeps the inventory private and works during an outage.
 */
export function createFilamentCatalog(file: string, source: string, now = Date.now) {
  let stored: Promise<StoredCatalog | null> | undefined;
  let refreshing: Promise<void> | undefined;
  let lastAttempt = -Infinity;

  const read = async (): Promise<StoredCatalog | null> => {
    try {
      const catalog = JSON.parse(await readFile(file, 'utf8')) as StoredCatalog;
      return catalog.source === source && catalog.entries ? catalog : null;
    } catch {
      return null;
    }
  };

  async function refresh(current: StoredCatalog | null) {
    lastAttempt = now();
    try {
      const result = await download(source, current?.etag ?? null);
      if (!result && !current) return;
      const next = { source, ...(result ?? current!), checkedAt: now() };
      stored = Promise.resolve(next);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(`${file}.tmp`, JSON.stringify(next));
      await rename(`${file}.tmp`, file);
    } catch (reason) {
      // The previous copy stays in use; a later lookup tries again.
      console.warn(
        'Could not refresh the filament catalog:',
        reason instanceof Error ? reason.message : reason,
      );
    }
  }

  return async function find(code: string) {
    stored ??= read();
    const catalog = await stored;
    const known = catalog?.entries[code];
    if (source && now() - (catalog?.checkedAt ?? -Infinity) > MAX_AGE && now() - lastAttempt > RETRY_AFTER)
      refreshing ??= refresh(catalog).finally(() => {
        refreshing = undefined;
      });
    // Known codes answer at once; unknown ones may have been added since the last download.
    if (!known) await refreshing;
    const latest = await stored;
    return { available: Boolean(latest), matches: known ?? latest?.entries[code] ?? [] };
  };
}
