// QA-only provider adapter. No live charges or database mutations.
export type SandboxConfig = {
  enabled: boolean;
  accessToken: string;
  testSellerId: string;
};
type Fetcher = typeof fetch;
type RecordData = Record<string, unknown>;
const API = 'https://api.mercadopago.com';
const MAX_CENTS = 100000000;
function object(value: unknown): RecordData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Respuesta inválida de Mercado Pago');
  return value as RecordData;
}
function identifier(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === 'string' && /^[0-9]{1,24}$/.test(value)) return value;
  throw new Error('Identificador inválido de Mercado Pago');
}
function validReference(value: string): boolean { return /^qa-[a-zA-Z0-9_-]{8,120}$/.test(value); }
function amountCents(value: unknown): number {
  if (typeof value !== 'number' && typeof value !== 'string') throw new Error('Importe inválido');
  const raw = String(value);
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(raw)) throw new Error('Importe inválido');
  const [whole, fraction = ''] = raw.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) throw new Error('Importe inválido');
  return cents;
}
function validateAmount(cents: number): void {
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) throw new Error('Importe inválido');
}
export function assertSandboxSeller(value: unknown, sellerId: string): void {
  const data = object(value);
  if (data.site_id !== 'MLM' || identifier(data.id) !== sellerId || !Array.isArray(data.tags) || !data.tags.includes('test_user')) {
    throw new Error('La cuenta no se pudo verificar como vendedor mexicano de prueba');
  }
}
export function verifySandboxPayment(value: unknown, expected: { paymentId: string; sellerId: string; reference: string; totalCents: number }): { id: string; totalCents: number; approved: boolean } {
  const data = object(value);
  validateAmount(expected.totalCents);
  if (!validReference(expected.reference) || identifier(data.id) !== expected.paymentId || identifier(data.collector_id) !== expected.sellerId
      || data.live_mode !== false || data.external_reference !== expected.reference || data.currency_id !== 'MXN'
      || amountCents(data.transaction_amount) !== expected.totalCents) {
    throw new Error('El pago no coincide con la cuenta de prueba');
  }
  return { id: expected.paymentId, totalCents: expected.totalCents, approved: data.status === 'approved' };
}
export function createSandboxGateway(config: SandboxConfig, fetcher: Fetcher = fetch) {
  async function request(path: string, payload?: RecordData): Promise<RecordData> {
    if (!config.enabled || !config.accessToken || !/^[0-9]{1,24}$/.test(config.testSellerId)) throw new Error('Mercado Pago QA no está habilitado');
    let response: Response;
    try {
      response = await fetcher(API + path, {
        method: payload ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + config.accessToken, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
    } catch { throw new Error('Mercado Pago QA no disponible'); }
    if (!response.ok) throw new Error('Mercado Pago QA devolvió HTTP ' + response.status);
    try { return object(await response.json()); } catch { throw new Error('Respuesta inválida de Mercado Pago'); }
  }
  async function validateSeller() { assertSandboxSeller(await request('/users/me'), config.testSellerId); }
  return {
    async validateSeller() { await validateSeller(); },
    // Caller must supply a reference and total from a persisted server-side checkout snapshot.
    async createPreference(input: { reference: string; totalCents: number }) {
      validateAmount(input.totalCents);
      if (!validReference(input.reference)) throw new Error('Referencia QA inválida');
      await validateSeller();
      const result = await request('/checkout/preferences', {
        items: [{ id: input.reference, title: 'ASIT FOOD · prueba QA', currency_id: 'MXN', quantity: 1, unit_price: input.totalCents / 100 }],
        external_reference: input.reference,
      });
      if (typeof result.id !== 'string' || !result.id) throw new Error('Preferencia inválida');
      const raw = result.sandbox_init_point ?? result.init_point;
      if (typeof raw !== 'string') throw new Error('No se obtuvo URL de checkout');
      const url = new URL(raw);
      if (url.protocol !== 'https:' || url.username || url.password || url.port || !['www.mercadopago.com.mx', 'sandbox.mercadopago.com.mx', 'mercadopago.com.mx'].includes(url.hostname)) throw new Error('URL de checkout no autorizada');
      return { preferenceId: result.id, checkoutUrl: url.toString() };
    },
    async lookupPayment(input: { paymentId: string; reference: string; totalCents: number }) {
      if (!/^[0-9]{1,24}$/.test(input.paymentId)) throw new Error('Identificador de pago inválido');
      await validateSeller();
      return verifySandboxPayment(await request('/v1/payments/' + input.paymentId), { ...input, sellerId: config.testSellerId });
    }
  };
}
