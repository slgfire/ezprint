import { lookupFilamentBarcode } from '../../services/filament-barcodes';
import { requireUser } from '../../utils/auth';

defineRouteMeta({
  openAPI: {
    summary: 'Look up a filament by product barcode',
    tags: ['Filaments'],
    security: [{ cookieAuth: [] }],
    parameters: [{ in: 'query', name: 'code', required: true, schema: { type: 'string' } }],
  },
});

export default defineEventHandler(async (event) => {
  await requireUser(event);
  return lookupFilamentBarcode(getQuery(event));
});
