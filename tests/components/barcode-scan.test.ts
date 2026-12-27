import { getQuery } from 'h3';
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import BarcodeScan from '../../app/components/modules/filaments/BarcodeScan.vue';

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
mockNuxtImport('readBarcodes', () => read);
registerEndpoint('/api/filament-barcodes', (event) => ({
  code: getQuery(event).code,
  filament: null,
  matches: [],
  catalogAvailable: true,
}));
registerEndpoint('/api/filaments', () => ({ items: [], total: 0, page: 1, pageSize: 100 }));
registerEndpoint('/api/settings/features', () => ({
  printSeriesEnabled: true,
  spoolManagementEnabled: true,
}));

registerEndpoint('/api/settings', () => ({ currency: 'EUR', electricityPrice: '0.3' }));

let wrapper: Awaited<ReturnType<typeof mountSuspended>>;
afterEach(() => wrapper.unmount());

async function choosePhoto() {
  wrapper = await mountSuspended(BarcodeScan);
  await wrapper.get('button').trigger('click');
  await flushPromises();
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'box.jpg', { type: 'image/jpeg' })] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await flushPromises();
}

it('explains that only a batch code was found and offers nothing to create', async () => {
  read.mockResolvedValue({ codes: [], otherOnly: true });
  await choosePhoto();
  await vi.waitFor(() =>
    expect(document.body.textContent).toMatch(/batch or shipping code|Chargen- oder Versandnummer/),
  );
  expect(document.querySelector('[aria-live="polite"] .font-mono')).toBeNull();
});

it('lets the user choose when a photo shows several product codes', async () => {
  read.mockResolvedValue({ codes: ['6975337032106', '036000291452'], otherOnly: false });
  await choosePhoto();
  const button = await vi.waitFor(() => {
    const found = [...document.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('036000291452'),
    );
    expect(found).toBeDefined();
    return found!;
  });
  button.click();
  await vi.waitFor(() =>
    expect(document.querySelector('[aria-live="polite"] .font-mono')?.textContent).toBe('036000291452'),
  );
});
