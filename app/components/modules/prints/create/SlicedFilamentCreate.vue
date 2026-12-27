<template>
  <div>
    <UButton
      size="sm"
      color="neutral"
      variant="outline"
      icon="i-tabler-plus"
      class="max-w-full"
      :loading="busy"
      :label="t('prints.import.createFilament')"
      @click="openDialog"
    />
    <ModulesMasterDataDialog
      v-if="open"
      v-model:open="open"
      resource="filaments"
      :defaults="defaults"
      :manufacturer-suggestion="missing.vendor ?? undefined"
      :notice="notice"
      @saved="emit('created', $event.id)"
    />
  </div>
</template>

<script setup lang="ts">
import type { MasterDataListItem, PaginatedResponse } from '#shared/types/master-data';
import type { MissingFilament } from '~/utils/print-parts';

const { missing } = defineProps<{ missing: MissingFilament }>();
const emit = defineEmits<{ created: [id: string] }>();
const { t } = useI18n();
const busy = ref(false);
const open = ref(false);
const defaults = ref<Record<string, unknown>>({});
const notice = computed(() =>
  [
    t('prints.import.checkFilament'),
    missing.pricePerKg && t('prints.import.slicerPrice'),
    missing.vendor && t('prints.import.slicerVendor', { vendor: missing.vendor }),
  ]
    .filter(Boolean)
    .join(' '),
);

async function findManufacturer() {
  if (!missing.vendor) return '';
  const vendor = missing.vendor.toLowerCase();
  try {
    const { items } = await $fetch<PaginatedResponse<MasterDataListItem>>('/api/manufacturers', {
      query: { search: missing.vendor, page: 1, pageSize: 100 },
    });
    return items.find((item) => item.name.toLowerCase() === vendor)?.id ?? '';
  } catch {
    // The manufacturer is only a suggestion and can still be chosen in the form.
    return '';
  }
}

async function openDialog() {
  busy.value = true;
  const manufacturerId = await findManufacturer();
  defaults.value = {
    manufacturerId,
    material: missing.material,
    colorHex: missing.colorHex,
    // Slicer prices apply to one kilogram, which is also the default net weight of the form.
    ...(missing.pricePerKg ? { purchasePrice: missing.pricePerKg } : {}),
  };
  busy.value = false;
  open.value = true;
}
</script>
