import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';

/** Excerpt in the format of the Open Filament Database export `json/all.json.gz`. */
export const catalogExport = {
  version: '2026.12.27',
  brands: [{ id: 'b1', name: 'Bambu Lab' }],
  filaments: [
    { id: 'f1', brand_id: 'b1', name: 'Metal', material: 'PLA' },
    { id: 'f2', brand_id: 'b1', name: 'Bambu PETG Matte', material: 'PETG' },
  ],
  variants: [
    { id: 'v1', filament_id: 'f1', name: 'Copper Brown', color_hex: '#AA6443' },
    { id: 'v2', filament_id: 'f2', name: 'White', color_hex: '#ffffff' },
  ],
  sizes: [
    { id: 's1', variant_id: 'v1', gtin: '6975337032106', filament_weight: 1000 },
    { id: 's2', variant_id: 'v2', gtin: '06937285513588', filament_weight: 1000 },
  ] as Record<string, unknown>[],
};

export async function startFakeFilamentCatalog(port = 0) {
  const state = {
    mode: 'ok' as 'ok' | 'error' | 'empty',
    etag: '"1"',
    requests: 0,
    unchanged: 0,
    data: catalogExport,
  };
  const server = createServer((request, response) => {
    state.requests++;
    if (state.mode === 'error') return response.writeHead(503).end();
    if (request.headers['if-none-match'] === state.etag) {
      state.unchanged++;
      return response.writeHead(304).end();
    }
    response.writeHead(200, { etag: state.etag, 'content-type': 'application/gzip' });
    response.end(gzipSync(JSON.stringify(state.mode === 'empty' ? {} : state.data)));
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  server.unref();
  const address = server.address() as { port: number };
  return { state, url: `http://127.0.0.1:${address.port}`, close: () => server.close() };
}

// Playwright starts this file as its own process.
const port = Number(process.argv[2]);
if (process.argv[1]?.endsWith('fake-filament-catalog.ts') && port) {
  await startFakeFilamentCatalog(port);
  setInterval(() => {}, 60_000);
}
