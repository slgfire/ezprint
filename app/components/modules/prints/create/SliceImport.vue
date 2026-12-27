<template>
  <div class="space-y-3 rounded-lg border border-dashed border-default p-4">
    <UFormField :label="t('prints.import.label')" :help="t('prints.import.help')">
      <!-- eslint-disable vue/html-self-closing -->
      <input
        class="block w-full rounded-md border border-default bg-default px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-elevated file:px-3 file:py-1.5 file:text-sm file:font-medium"
        type="file"
        accept=".3mf"
        :aria-label="t('prints.import.label')"
        :disabled="busy"
        @change="importFile"
      />
      <!-- eslint-enable vue/html-self-closing -->
    </UFormField>
    <UAlert v-if="message" :color="message.color" variant="subtle" :description="message.text" />
  </div>
</template>

<script setup lang="ts">
import type { MasterDataListItem, PaginatedResponse } from '#shared/types/master-data';
import type { PrintPartForm } from '~/utils/print-parts';
import type { PrinterSelection } from '~/utils/sliced-print-parts';

const { parts } = defineProps<{ parts: PrintPartForm[] }>();
const emit = defineEmits<{
  imported: [result: { name: string; parts: PrintPartForm[]; replace: boolean }];
}>();
const { t } = useI18n();
const { enabled: spoolManagementEnabled } = useSpoolManagement();
const busy = ref(false);
const message = ref<{ color: 'success' | 'error'; text: string } | null>(null);

async function loadFilaments() {
  const items: MasterDataListItem[] = [];
  let page = 1;
  let total: number;
  do {
    const result = await $fetch<PaginatedResponse<MasterDataListItem>>('/api/filaments', {
      query: { page, pageSize: 100 },
    });
    items.push(...result.items);
    total = result.total;
    if (!result.items.length) break;
    page++;
  } while (items.length < total);
  return items;
}

/** Reuses the printer chosen for the first part, or the only printer in the inventory. */
async function loadSelection(): Promise<PrinterSelection | undefined> {
  const first = parts[0];
  if (first?.printerId)
    return {
      printerId: first.printerId,
      buildPlateId: first.buildPlateId,
      hotendIds: first.hotends.map((entry) => entry.componentId).filter(Boolean),
      otherComponentIds: first.otherComponentIds,
    };
  const printers = await $fetch<PaginatedResponse<MasterDataListItem>>('/api/printers', {
    query: { page: 1, pageSize: 2 },
  });
  if (printers.total !== 1) return undefined;
  const printerId = printers.items[0]!.id;
  return { printerId, ...(await loadPrintComponentDefaults(printerId)) };
}

async function importFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  busy.value = true;
  message.value = null;
  try {
    const plates = await readSliced3mf(file);
    const settings = await readSlicerSettings(file);
    const [filaments, selection] = await Promise.all([loadFilaments(), loadSelection()]);
    // Only an untouched initial part is replaced; anything the user entered is kept.
    const replace = parts.length === 1 && parts[0]!.filaments.every((entry) => !entry.filamentId);
    if (plates.length + (replace ? 0 : parts.length) > 100) {
      message.value = { color: 'error', text: t('prints.import.tooMany') };
      return;
    }
    emit('imported', {
      name: printNameFromFile(file.name),
      parts: plates.map((plate) =>
        createPartFromPlate(plate, filaments, {
          selection,
          settings: settings.filaments,
          spoolManagementEnabled: spoolManagementEnabled.value,
        }),
      ),
      replace,
    });
    message.value = {
      color: 'success',
      text: [
        t('prints.import.done', { count: plates.length }),
        settings.printerModel && t('prints.import.slicedFor', { printer: settings.printerModel }),
      ]
        .filter(Boolean)
        .join(' '),
    };
  } catch (reason) {
    const code = reason instanceof SlicedFileError ? reason.code : 'failed';
    message.value = { color: 'error', text: t(`prints.import.${code}`) };
  } finally {
    busy.value = false;
    // Allow selecting the same file again after it was sliced anew.
    input.value = '';
  }
}
</script>
