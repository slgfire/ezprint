import type { MasterDataListItem } from './master-data';

/** Product from the bundled Open Filament Database extract. */
export interface FilamentBarcodeMatch {
  manufacturer: string;
  material: string;
  colorName: string;
  colorHex: string | null;
  netWeightGrams: string;
}

export interface FilamentBarcodeResult {
  code: string;
  /** Active inventory record this code was saved for. */
  filament: MasterDataListItem | null;
  matches: FilamentBarcodeMatch[];
}
