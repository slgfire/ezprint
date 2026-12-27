import { describe, expect, it } from 'vitest';
import { selectProductCodes } from '../app/utils/read-barcodes';
import { normalizeBarcode } from '../shared/utils/barcode';
import { flattenLighting } from '../app/utils/flatten-lighting';

describe('product barcodes', () => {
  it('treats all spellings of one product number alike', () => {
    for (const code of ['036000291452', '0036000291452', '00036000291452', ' 0 36000-29145 2 '])
      expect(normalizeBarcode(code)).toBe('0036000291452');
    expect(normalizeBarcode('96385074')).toBe('96385074');
    expect(normalizeBarcode('16975337032103')).toBe('16975337032103');
  });
  it.each(['6975337032107', '697533703211', '000000000000', 'AB12345678', '1234567890', ''])(
    'rejects mistyped numbers and batch codes: %s',
    (code) => expect(normalizeBarcode(code)).toBeNull(),
  );
  it('prefers product numbers over other codes on the box', () => {
    const label = ['AB12345678', '6975337032106'];
    expect(selectProductCodes([label, ['06975337032106']], false)).toEqual({
      codes: ['6975337032106'],
      otherOnly: false,
    });
    expect(selectProductCodes([['AB12345678'], []], true)).toEqual({ codes: [], otherOnly: true });
    expect(selectProductCodes([[], []], true)).toEqual({ codes: [], otherOnly: false });
  });
  it('needs two matching readings, because a misread code can have a valid check digit', () => {
    const [right, wrong] = ['6937285513588', '6937285413482'];
    expect(selectProductCodes([[wrong]], false).codes).toEqual([]);
    expect(selectProductCodes([[right, wrong], [right]], false).codes).toEqual([right]);
    expect(selectProductCodes([[right], []], true).codes).toEqual([right]);
    expect(selectProductCodes([[right], [wrong]], true).codes).toEqual([right, wrong]);
  });
});

describe('lighting correction', () => {
  it('separates bars from gaps in light and in shadow', () => {
    const width = 200;
    const data = new Uint8ClampedArray(width * 40 * 4).fill(255);
    const isBar = (x: number) => x % 8 < 4;
    for (let at = 0; at < width * 40; at++) {
      const x = at % width;
      // A gap in the shadow (60) is darker than a bar in the light (90).
      const [bar, gap] = x < 100 ? [90, 250] : [15, 60];
      data.fill(isBar(x) ? bar! : gap!, at * 4, at * 4 + 3);
    }
    flattenLighting({ data, width, height: 40, colorSpace: 'srgb' } as ImageData);
    for (const x of [18, 22, 50, 54, 146, 150, 178, 182])
      expect(data[(20 * width + x) * 4]! < 127, `column ${x}`).toBe(isBar(x));
  });
});
