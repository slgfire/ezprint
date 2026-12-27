import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MasterDataDialog from '../../app/components/modules/master-data/Dialog.vue';
import SlicedFilamentCreate from '../../app/components/modules/prints/create/SlicedFilamentCreate.vue';
import SliceImport from '../../app/components/modules/prints/create/SliceImport.vue';
import { createPrintPartForm, defaultHotends } from '../../app/utils/print-parts';
import {
  assignCreatedFilament,
  createPartFromPlate,
  matchFilament,
} from '../../app/utils/sliced-print-parts';
import {
  parseSliceInfo,
  printNameFromFile,
  readSliced3mf,
  readSlicerSettings,
} from '../../app/utils/sliced-3mf';
import { createSliced3mf, projectSettings, sliceInfo } from '../utils/sliced-3mf';

function filament(id: string, material: string, colorHex: string) {
  return { id, name: id, archivedAt: null, material, colorHex };
}
const blue = filament('blue', 'PLA', '#0000ff');
const red = filament('red', 'PETG Basic', '#FF0000');
let printers: Array<{ id: string; name: string; archivedAt: null }>;
registerEndpoint('/api/filaments', () => ({ items: [blue, red], total: 2, page: 1, pageSize: 100 }));
registerEndpoint('/api/printers', () => ({
  items: printers,
  total: printers.length,
  page: 1,
  pageSize: 2,
}));
registerEndpoint('/api/components', () => ({
  items: [
    { id: 'plate', type: 'BUILD_PLATE', alwaysUsed: true, printerIds: ['only'], name: '', archivedAt: null },
    { id: 'hotend', type: 'HOTEND', alwaysUsed: true, printerIds: ['only'], name: '', archivedAt: null },
  ],
  total: 2,
  page: 1,
  pageSize: 100,
}));
beforeEach(() => {
  printers = [{ id: 'only', name: 'Only printer', archivedAt: null }];
});

describe('reading sliced 3MF files', () => {
  it.each([false, true])('reads time and material per plate (stored: %s)', async (store) => {
    const plates = await readSliced3mf(new Blob([await createSliced3mf(sliceInfo, { store })]));
    expect(plates).toEqual([
      {
        index: 1,
        durationSeconds: 5430,
        filaments: [
          { id: 1, material: 'PLA', colorHex: '#0000FF', usedGrams: '12.25' },
          { id: 2, material: 'PETG', colorHex: '#FF0000', usedGrams: '10.5' },
        ],
      },
      {
        index: 3,
        durationSeconds: 20,
        filaments: [{ id: 1, material: 'PLA', colorHex: '#0000FF', usedGrams: '0.4' }],
      },
    ]);
  });
  it('distinguishes unsliced projects from unreadable files', async () => {
    const read = async (info: string | null) => readSliced3mf(new Blob([await createSliced3mf(info)]));
    await expect(read(null)).rejects.toMatchObject({ code: 'notSliced' });
    await expect(read('<config><header/></config>')).rejects.toMatchObject({ code: 'notSliced' });
    await expect(read(sliceInfo.replace('value="5430"', 'value="soon"'))).rejects.toMatchObject({
      code: 'invalid',
    });
    await expect(readSliced3mf(new Blob(['not a zip']))).rejects.toMatchObject({ code: 'invalid' });
    await expect(readSliced3mf(new Blob([]))).rejects.toMatchObject({ code: 'invalid' });
  });
  it('rejects an oversized compressed entry', async () => {
    const file = new Blob([await createSliced3mf(`<config>${' '.repeat(6 * 1024 * 1024)}</config>`)]);
    await expect(readSliced3mf(file)).rejects.toMatchObject({ code: 'invalid' });
  });
  it('reads the printer model and tolerates its absence', async () => {
    expect(await readSlicerSettings(new Blob([await createSliced3mf()]))).toEqual({
      printerModel: 'Synthetic Printer',
      filaments: [],
    });
    expect(await readSlicerSettings(new Blob(['not a zip']))).toEqual({ printerModel: null, filaments: [] });
  });
  it('reads filament profiles and ignores missing, zero, or malformed values', async () => {
    const read = async (settings: object) =>
      (await readSlicerSettings(new Blob([await createSliced3mf(sliceInfo, { settings })]))).filaments;
    expect(await read(projectSettings)).toEqual([
      {
        type: 'PLA',
        vendor: 'Synthetic Maker',
        profile: 'Synthetic PLA Matte @Printer',
        pricePerKg: '24.99',
      },
      { type: 'PETG', vendor: null, profile: 'Generic PETG @Printer', pricePerKg: null },
      { type: 'PLA', vendor: null, profile: 'Generic PLA', pricePerKg: '20' },
    ]);
    expect(await read({ filament_type: ['PLA'], filament_vendor: 'text', filament_cost: ['-1'] })).toEqual([
      { type: 'PLA', vendor: null, profile: '', pricePerKg: null },
    ]);
  });
  it('derives the print name from the file name', () => {
    expect(printNameFromFile('Box v2.gcode.3mf')).toBe('Box v2');
    expect(printNameFromFile('Box.3MF')).toBe('Box');
  });
});

describe('creating parts from plates', () => {
  const line = { id: 1, material: 'PLA', colorHex: '#0000FF', usedGrams: '1' };
  it('selects a filament only when the match is unambiguous', () => {
    expect(matchFilament(line, [blue, red])).toBe('blue');
    expect(matchFilament({ ...line, material: 'PETG', colorHex: '#FF0000' }, [blue, red])).toBe('red');
    expect(matchFilament(line, [blue, filament('blue-2', 'PLA', '#0000FF')])).toBe('');
    expect(matchFilament({ ...line, material: 'PLA-CF' }, [blue])).toBe('');
    expect(matchFilament({ ...line, colorHex: null }, [blue])).toBe('');
  });
  it('combines slots with the same filament unless separate spools are tracked', () => {
    const plate = {
      index: 1,
      durationSeconds: 60,
      filaments: [
        { ...line, usedGrams: '0.1' },
        { ...line, usedGrams: '0.2' },
      ],
    };
    const create = (spoolManagementEnabled: boolean) =>
      createPartFromPlate(plate, [blue], { spoolManagementEnabled }).filaments.map(
        (entry) => entry.usedGrams,
      );
    expect(create(false)).toEqual(['0.3']);
    expect(create(true)).toEqual(['0.1', '0.2']);
  });
  it('rounds to minutes and does not count the duration once per hotend', () => {
    const [first, second] = parseSliceInfo(sliceInfo).map((plate) =>
      createPartFromPlate(plate, [], {
        selection: { printerId: 'p', buildPlateId: 'b', hotendIds: ['h1', 'h2'], otherComponentIds: [] },
        spoolManagementEnabled: false,
      }),
    );
    expect(first!.hotends).toEqual([
      { componentId: 'h1', hours: 1, minutes: 31 },
      { componentId: 'h2', hours: 0, minutes: 0 },
    ]);
    expect(second!.hotends[0]).toMatchObject({ hours: 0, minutes: 1 });
    expect(defaultHotends(['h1', 'h2'])).toEqual([
      { componentId: 'h1', hours: 1, minutes: 0 },
      { componentId: 'h2', hours: 1, minutes: 0 },
    ]);
  });
});

describe('missing filaments', () => {
  const line = { id: 1, material: 'PLA', colorHex: '#0000FF', usedGrams: '1' };
  const matte = {
    type: 'PLA',
    vendor: 'Synthetic Maker',
    profile: 'Synthetic PLA Matte @Printer',
    pricePerKg: '24.99',
  };
  const part = (
    lines: (typeof line)[],
    inventory: ReturnType<typeof filament>[],
    settings = [matte],
    spoolManagementEnabled = true,
  ) =>
    createPartFromPlate({ index: 1, durationSeconds: 60, filaments: lines }, inventory, {
      settings,
      spoolManagementEnabled,
    });

  it('suggests a record from the slicer profile only when nothing matches', () => {
    expect(part([line], []).filaments[0]).toMatchObject({
      filamentId: '',
      slicedAs: 'Synthetic Maker · PLA Matte · #0000FF',
      missing: { vendor: 'Synthetic Maker', material: 'PLA Matte', colorHex: '#0000FF', pricePerKg: '24.99' },
    });
    expect(part([line], [blue]).filaments[0]).toMatchObject({ filamentId: 'blue', missing: undefined });
    const twice = [blue, filament('blue-2', 'PLA', '#0000FF')];
    expect(part([line], twice).filaments[0]).toMatchObject({ filamentId: '', missing: undefined });
    expect(
      part([{ ...line, colorHex: null as unknown as string }], []).filaments[0]!.missing,
    ).toBeUndefined();
  });
  it('does not confuse variants of one material', () => {
    const basic = filament('basic', 'PLA Basic', '#0000FF');
    const other = filament('matte', 'PLA Matte', '#0000FF');
    expect(part([line], [basic]).filaments[0]).toMatchObject({
      filamentId: '',
      missing: { material: 'PLA Matte' },
    });
    expect(part([line], [basic, other]).filaments[0]!.filamentId).toBe('matte');
  });
  it.each([
    [{ ...matte, profile: 'My PLA for boxes' }, 'PLA'],
    [{ ...matte, profile: 'Synthetic Maker PLA-CF' }, 'PLA'],
    [{ ...matte, profile: 'Synthetic Maker PLA Silk' }, 'PLA Silk'],
    [{ ...matte, vendor: null, profile: 'Generic PLA High Speed @Printer' }, 'PLA High Speed'],
  ])('uses a variant only from a vendor profile name: %o', (settings, material) => {
    expect(part([line], [], [settings]).filaments[0]!.missing!.material).toBe(material);
  });
  it('ignores a profile whose type differs from the sliced material', () => {
    expect(part([line], [], [{ ...matte, type: 'PETG' }]).filaments[0]!.missing).toEqual({
      vendor: null,
      material: 'PLA',
      colorHex: '#0000FF',
      pricePerKg: null,
    });
  });
  it('fills every line of the same missing filament and keeps choices made by the user', () => {
    const parts = [part([line], []), part([line, { ...line, colorHex: '#FF0000' }], []), part([line], [])];
    parts[2]!.filaments[0]!.filamentId = 'chosen';
    assignCreatedFilament(parts, parts[0]!.filaments[0]!.missing!, 'new');
    expect(parts.map((entry) => entry.filaments.map((item) => item.filamentId))).toEqual([
      ['new'],
      ['new', ''],
      ['chosen'],
    ]);
  });
  it('combines identical missing slots when spools are not tracked', () => {
    expect(part([line, line], [], [matte], false).filaments).toHaveLength(1);
    expect(part([line, line], [], [matte], true).filaments).toHaveLength(2);
  });

  it.each([
    ['Synthetic Maker', 'maker'],
    ['Unknown Maker', ''],
  ])('opens the filament form prefilled for %s', async (vendor, manufacturerId) => {
    registerEndpoint('/api/manufacturers', () => ({
      items: [
        { id: 'long', name: 'Synthetic Maker Pro', archivedAt: null },
        { id: 'maker', name: 'synthetic maker', archivedAt: null },
      ],
      total: 2,
      page: 1,
      pageSize: 100,
    }));
    const wrapper = await mountSuspended(SlicedFilamentCreate, {
      props: { missing: { vendor, material: 'PLA Matte', colorHex: '#0000FF', pricePerKg: '24.99' } },
    });
    await wrapper.get('button').trigger('click');
    await vi.waitFor(() => expect(wrapper.findComponent(MasterDataDialog).exists()).toBe(true));
    const dialog = wrapper.findComponent(MasterDataDialog);
    expect(dialog.props()).toMatchObject({
      resource: 'filaments',
      manufacturerSuggestion: vendor,
      defaults: { manufacturerId, material: 'PLA Matte', colorHex: '#0000FF', purchasePrice: '24.99' },
    });
    expect(dialog.props('notice')).toContain('1 kg');
    await wrapper.setProps({ missing: { vendor, material: 'PLA', colorHex: '#0000FF', pricePerKg: null } });
    expect(dialog.props('notice')).not.toContain('1 kg');
    dialog.vm.$emit('saved', { id: 'new' });
    expect(wrapper.emitted('created')).toEqual([['new']]);
    wrapper.unmount();
  });
});

describe('import control', () => {
  async function importWith(content: BlobPart, parts = [createPrintPartForm()]) {
    const wrapper = await mountSuspended(SliceImport, { props: { parts } });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, 'files', { value: [new File([content], 'Box.gcode.3mf')] });
    await input.trigger('change');
    await vi.waitFor(() => expect(wrapper.findComponent({ name: 'UAlert' }).exists()).toBe(true));
    return wrapper;
  }
  it('fills an untouched print and selects the only printer', async () => {
    const wrapper = await importWith(await createSliced3mf());
    const result = wrapper.emitted('imported')![0]![0] as {
      parts: ReturnType<typeof createPrintPartForm>[];
    };
    expect(result).toMatchObject({ name: 'Box', replace: true });
    expect(wrapper.text()).toContain('Synthetic Printer');
    expect(result.parts).toHaveLength(2);
    expect(result.parts[0]).toMatchObject({
      printerId: 'only',
      buildPlateId: 'plate',
      hotends: [{ componentId: 'hotend', hours: 1, minutes: 31 }],
      filaments: [
        { filamentId: 'blue', usedGrams: '12.25' },
        { filamentId: 'red', usedGrams: '10.5' },
      ],
    });
    wrapper.unmount();
  });
  it('leaves the printer open when several exist and keeps entered parts', async () => {
    printers.push({ id: 'second', name: 'Second printer', archivedAt: null });
    const part = createPrintPartForm();
    part.filaments[0]!.filamentId = 'blue';
    const wrapper = await importWith(await createSliced3mf(), [part]);
    expect(wrapper.emitted('imported')![0]![0]).toMatchObject({
      replace: false,
      parts: [{ printerId: '' }, {}],
    });
    wrapper.unmount();
  });
  it('reports an unsliced file without changing the form', async () => {
    const wrapper = await importWith(await createSliced3mf(null));
    expect(wrapper.emitted('imported')).toBeUndefined();
    expect(wrapper.findComponent({ name: 'UAlert' }).props('color')).toBe('error');
    wrapper.unmount();
  });
});
