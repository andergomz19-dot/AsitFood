import test from 'node:test';
import assert from 'node:assert/strict';
import { cents, settlement, summarize, totalOf } from '../lib/money.ts';
import { hashPassword, verifyPassword } from '../lib/password.ts';
test('245 en efectivo con 300 devuelve 55', () => { assert.equal(cents('245.00'), 24500); assert.deepEqual(settlement(24500, 'CASH', 30000), { received: 30000, change: 5500 }); });
test('rechaza importes inválidos, negativos e insuficientes', () => { for (const v of ['1.001', '-1', '1e3', 'NaN', '', '9999999'])
    assert.throws(() => cents(v)); assert.throws(() => settlement(24500, 'CASH', 24499)); assert.throws(() => settlement(24500, 'CASH', NaN)); });
test('sumas enteras y precio por cantidad', () => { assert.equal(totalOf([{ unitPrice: 4500, quantity: 1 }, { unitPrice: 12000, quantity: 1 }, { unitPrice: 8000, quantity: 1 }]), 24500); assert.throws(() => totalOf([{ unitPrice: 100000000, quantity: 2 }])); });
test('terminal y transferencia registran total exacto sin cambio', () => { for (const m of ['CARD', 'TRANSFER'] as const)
    assert.deepEqual(settlement(24500, m, 30000), { received: 24500, change: 0 }); });
test('cierre distingue medios y excluye cobros anulados', () => { assert.deepEqual(summarize([{ method: 'CASH', total: 24500 }, { method: 'CARD', total: 10000 }, { method: 'TRANSFER', total: 2000 }, { method: 'CASH', total: 9999, voidedAt: new Date() }], 10000), { CASH: 24500, CARD: 10000, TRANSFER: 2000, expected: 34500 }); });
test('contraseñas saladas y verificadas', () => { const a = hashPassword('GastroDemo2026!'), b = hashPassword('GastroDemo2026!'); assert.notEqual(a, b); assert.equal(verifyPassword('GastroDemo2026!', a), true); assert.equal(verifyPassword('wrong', a), false); assert.equal(verifyPassword('x', 'broken'), false); });
