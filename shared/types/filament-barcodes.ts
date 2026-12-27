import type { MasterDataListItem } from './master-data';

/** Product from the Open Filament Database. */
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
  /** False until the catalog has been downloaded once. */
  catalogAvailable: boolean;
}
