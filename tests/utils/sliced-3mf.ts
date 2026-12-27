import { ZipArchive } from 'archiver';
import { buffer } from 'node:stream/consumers';

/** Synthetic slicing result in the layout written by Bambu Studio and OrcaSlicer. */
export const sliceInfo = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header>
    <header_item key="X-BBL-Client-Type" value="slicer"/>
    <header_item key="X-BBL-Client-Version" value="02.00.00.00"/>
  </header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="printer_model_id" value="C12"/>
    <metadata key="prediction" value="5430"/>
    <metadata key="weight" value="22.75"/>
    <object identify_id="10" name="Synthetic &amp; box" skipped="false" />
    <filament id="1" tray_info_idx="GFA00" type="PLA" color="#0000FF" used_m="4.10" used_g="12.25" />
    <filament id="2" tray_info_idx="GFG00" type="PETG" color="#FF0000FF" used_m="3.50" used_g="10.50" />
    <filament id="3" tray_info_idx="GFA00" type="PLA" color="#FFFFFF" used_m="0.00" used_g="0.00" />
  </plate>
  <plate>
    <metadata key="index" value="3"/>
    <metadata key="prediction" value="20"/>
    <metadata key="weight" value="0.40"/>
    <filament id="1" tray_info_idx="GFA00" type="PLA" color="#0000FF" used_m="0.13" used_g="0.40" />
  </plate>
</config>`;

/** Per-filament settings; entry n belongs to the filament with id n + 1 in the slicing result. */
export const projectSettings = {
  printer_model: 'Synthetic Printer',
  filament_type: ['PLA', 'PETG', 'PLA'],
  filament_vendor: ['Synthetic Maker', 'Generic', 'Generic'],
  filament_settings_id: ['Synthetic PLA Matte @Printer', 'Generic PETG @Printer', 'Generic PLA'],
  filament_cost: ['24.99', '0', '20'],
};

export async function createSliced3mf(
  info: string | null = sliceInfo,
  options: { store?: boolean; settings?: object } = {},
) {
  const archive = new ZipArchive({ store: options.store ?? false });
  archive.append('<model/>', { name: '3D/3dmodel.model' });
  if (info !== null) archive.append(info, { name: 'Metadata/slice_info.config' });
  archive.append(JSON.stringify(options.settings ?? { printer_model: 'Synthetic Printer' }), {
    name: 'Metadata/project_settings.config',
  });
  archive.append('G1 X0\n'.repeat(1000), { name: 'Metadata/plate_1.gcode' });
  const content = buffer(archive);
  await archive.finalize();
  return content;
}
