export const MAX_CENTS = 100000000;
export function cents(value: string): number {
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim()))
        throw new Error('Importe inválido');
    const [whole, fraction = ''] = value.trim().split('.');
    const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (!Number.isSafeInteger(amount) || amount > MAX_CENTS)
        throw new Error('Importe fuera de rango');
    return amount;
}
export function totalOf(items: {
    unitPrice: number;
    quantity: number;
}[]): number {
    const total = items.reduce((n, i) => n + i.unitPrice * i.quantity, 0);
    if (!Number.isSafeInteger(total) || total < 0 || total > MAX_CENTS)
        throw new Error('Total fuera de rango');
    return total;
}
export function settlement(total: number, method: 'CASH' | 'CARD' | 'TRANSFER', received?: number) {
    const paid = method === 'CASH' ? received : total;
    if (!Number.isSafeInteger(total) || total < 0 || total > MAX_CENTS || paid === undefined || !Number.isSafeInteger(paid) || paid < total || paid > MAX_CENTS)
        throw new Error('Importe recibido insuficiente o inválido');
    return { received: paid, change: paid - total };
}
export function formatMoney(n: number, currency = 'MXN') { return new Intl.NumberFormat('es-MX', { style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 100); }
export function summarize(payments: {
    method: 'CASH' | 'CARD' | 'TRANSFER';
    total: number;
    voidedAt?: Date | null;
}[], opening: number) {
    const totals = { CASH: 0, CARD: 0, TRANSFER: 0 };
    for (const p of payments)
        if (!p.voidedAt)
            totals[p.method] += p.total;
    return { ...totals, expected: opening + totals.CASH };
}
