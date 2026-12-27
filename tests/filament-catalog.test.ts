import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFilamentCatalog, createFilamentCatalog } from '../server/utils/filament-catalog';
import { catalogExport, startFakeFilamentCatalog } from './utils/fake-filament-catalog';

const HOUR = 60 * 60 * 1000;
const known = '6975337032106';
const added = '0036000291452';

describe('filament catalog', () => {
  let directory: string;
  let file: string;
  let time: number;
  let fake: Awaited<ReturnType<typeof startFakeFilamentCatalog>>;
  const create = () => createFilamentCatalog(file, fake.url, () => time);
  const addCode = () => {
    fake.state.etag = '"2"';
    fake.state.data = {
      ...catalogExport,
      sizes: [...catalogExport.sizes, { id: 's3', variant_id: 'v1', gtin: added, filament_weight: 250 }],
    };
  };
  beforeEach(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    directory = mkdtempSync(join(tmpdir(), 'ezprint-catalog-'));
    file = join(directory, 'app.db.filament-catalog.json');
    time = 1_000 * HOUR;
    fake = await startFakeFilamentCatalog();
  });
  afterEach(() => {
    fake.close();
    vi.restoreAllMocks();
    rmSync(directory, { recursive: true, force: true });
  });

  it('reads the export and skips records the filament form could not use', () => {
    const entries = buildFilamentCatalog({
      ...catalogExport,
      sizes: [
        ...catalogExport.sizes,
        { variant_id: 'v1', gtin: '6975337032106', filament_weight: 1000 },
        { variant_id: 'v1', gtin: '6975337032107', filament_weight: 1000 },
        { variant_id: 'missing', gtin: added, filament_weight: 1000 },
        { variant_id: 'v1', gtin: added, filament_weight: 0 },
        { variant_id: 'v1' },
      ],
    });
    expect(entries).toEqual({
      [known]: [
        {
          manufacturer: 'Bambu Lab',
          material: 'PLA Metal',
          colorName: 'Copper Brown',
          colorHex: '#AA6443',
          netWeightGrams: '1000',
        },
      ],
      '6937285513588': [
        {
          manufacturer: 'Bambu Lab',
          material: 'PETG Matte',
          colorName: 'White',
          colorHex: '#FFFFFF',
          netWeightGrams: '1000',
        },
      ],
    });
  });

  it('downloads once a day and picks up new codes', async () => {
    const find = create();
    const [first] = await Promise.all([find(known), find(added)]);
    expect(first.matches).toHaveLength(1);
    addCode();
    time += 23 * HOUR;
    expect((await find(added)).matches).toEqual([]);
    expect(fake.state.requests).toBe(1);
    time += 2 * HOUR;
    expect((await find(added)).matches[0]?.netWeightGrams).toBe('250');
    expect(fake.state.requests).toBe(2);
  });

  it('survives a restart and does not download an unchanged catalog again', async () => {
    await create()(known);
    const restarted = create();
    expect((await restarted(known)).matches).toHaveLength(1);
    expect(fake.state.requests).toBe(1);
    time += 25 * HOUR;
    await restarted(added);
    await restarted(added);
    expect(fake.state).toMatchObject({ requests: 2, unchanged: 1 });
  });

  it.each(['error', 'empty'] as const)('keeps the previous copy after a bad answer: %s', async (mode) => {
    await create()(known);
    fake.state.etag = '"2"';
    fake.state.mode = mode;
    time += 25 * HOUR;
    const find = create();
    expect(await find(added)).toEqual({ available: true, matches: [] });
    expect((await find(known)).matches).toHaveLength(1);
    expect(fake.state.requests).toBe(2);
  });

  it('reports a missing catalog and tries again later', async () => {
    fake.state.mode = 'error';
    const find = create();
    expect(await find(known)).toEqual({ available: false, matches: [] });
    await find(known);
    expect(fake.state.requests).toBe(1);
    fake.state.mode = 'ok';
    time += HOUR;
    expect((await find(known)).available).toBe(true);
  });

  it('makes no request when turned off', async () => {
    expect(await createFilamentCatalog(file, '')(known)).toEqual({ available: false, matches: [] });
  });
});
