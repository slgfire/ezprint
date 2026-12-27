import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Browser } from '@playwright/test';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

const wasm = readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/writer/zxing_writer.wasm'));
prepareZXingModule({
  overrides: {
    wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer,
  },
});

/** Renders a synthetic box label as a JPEG, similar to a phone photo. */
export async function barcodePhoto(
  browser: Browser,
  codes: { text: string; format: 'EAN13' | 'UPCA' | 'Code128' }[],
  options: {
    transform?: string;
    blur?: number;
    barWidth?: number;
    /** Percentage of the code height cut off at the bottom, like the low bars on many boxes. */
    cut?: number;
    lighting?: string;
    background?: string;
    quality?: number;
  } = {},
) {
  const labels = await Promise.all(
    codes.map(async ({ text, format }) => (await writeBarcode(text, { format, scale: 4, addHRT: true })).svg),
  );
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  try {
    await page.setContent(`<style>
      body { margin: 0; height: 1200px; background: ${options.background ?? '#b98d5b'}; display: grid; place-items: center; overflow: hidden; }
      main { transform: ${options.transform ?? 'rotate(6deg)'}; filter: blur(${options.blur ?? 1}px); background: #f4f1ea; padding: 60px; }
      svg { display: block; clip-path: inset(0 0 ${options.cut ?? 0}% 0); zoom: ${(options.barWidth ?? 450) / 450}; margin: 30px; }px; height: auto; margin: 30px; }
      div { position: fixed; inset: 0; background: ${options.lighting ?? 'none'}; mix-blend-mode: multiply; }
    </style><main><h1>Synthetic filament box</h1>${labels.join('')}</main><div></div>`);
    return await page.screenshot({ type: 'jpeg', quality: options.quality ?? 75 });
  } finally {
    await page.close();
  }
}
