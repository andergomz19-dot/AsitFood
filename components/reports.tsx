'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, errorText, type Payment, type Shift } from './client';
import { Alert, Modal } from './ui';
import { formatMoney } from '@/lib/money';
const labels = { CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia' };
type Suggested = {currency:string;total:number;units:number;accounts:number};
type Audit = {
    id: string;
    action: string;
    targetId: string;
    reason: string;
    createdAt: string;
    user: {
        name: string;
    };
};
export function Reports() { const now = new Date().toISOString().slice(0, 10); const [from, setFrom] = useState(now), [to, setTo] = useState(now), [payments, setPayments] = useState<Payment[]>([]), [shifts, setShifts] = useState<Shift[]>([]), [audits, setAudits] = useState<Audit[]>([]), [suggested,setSuggested]=useState<Suggested[]>([]), [error, setError] = useState(''), [selected, setSelected] = useState<Payment | null>(null), [reason, setReason] = useState(''), [busy, setBusy] = useState(false); const query = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`; const refresh = useCallback(async () => { setError(''); try {
    const [p, s, a, u] = await Promise.all([api<Payment[]>(`admin/sales?${query}`), api<Shift[]>(`admin/shifts?${query}`), api<Audit[]>('admin/audit'),api<Suggested[]>(`admin/suggested-sales?${query}`)]);
    setSuggested(u);
    setPayments(p);
    setShifts(s);
    setAudits(a);
}
catch (e) {
    setError(errorText(e));
} }, [query]); useEffect(() => { void refresh(); }, [refresh]); const currencies = [...new Set(payments.map(p => p.currency))]; return <div className="stack"><div><div className="eyebrow">Control del negocio</div><h1>Ventas y cierres</h1></div><div className="row"><label>Desde (UTC)<input type="date" value={from} onChange={e => setFrom(e.target.value)}/></label><label>Hasta (UTC)<input type="date" value={to} onChange={e => setTo(e.target.value)}/></label><a className="btn primary" href={`/api/admin/sales.csv?${query}`}>Exportar CSV</a><button className="secondary" onClick={() => void refresh()}>Actualizar</button></div><Alert message={error}/><div className="gridcards"><div className="card"><p>Cuentas cobradas</p><strong className="money">{payments.length}</strong></div>{currencies.map(c => <div key={c} className="card stack"><p>Ventas · {c}</p><strong className="money">{formatMoney(payments.filter(p => p.currency === c).reduce((n, p) => n + p.total, 0), c)}</strong>{Object.entries(labels).map(([m, l]) => <p key={m}>{l}: {formatMoney(payments.filter(p => p.currency === c && p.method === m).reduce((n, p) => n + p.total, 0), c)}</p>)}</div>)}</div><h2>Venta sugerida</h2><p className="muted">Complementos seleccionados desde una recomendación y cobrados. No estima cuánto habría vendido el negocio sin sugerencias.</p><div className="gridcards">{suggested.length?suggested.map(s=><article className="card stack" key={s.currency}><p>Importe atribuido · {s.currency}</p><strong className="money">{formatMoney(s.total,s.currency)}</strong><p>{s.units} unidades · {s.accounts} cuentas cobradas</p></article>):<p className="card">Sin complementos cobrados en este periodo.</p>}</div><h2>Ventas registradas</h2><div className="gridcards">{payments.map(p => <article className="card stack" key={p.id}><h3>{p.account.reference}</h3><p className="money">{formatMoney(p.total, p.currency)}</p><p>{labels[p.method]} · {p.user.name}</p><p className="muted">{new Date(p.createdAt).toLocaleString('es-MX')}</p><button className="secondary" onClick={() => { setSelected(p); setReason(''); setError(''); }}>Anular cobro</button></article>)}</div>{!payments.length && <p>No hay ventas cobradas en este periodo.</p>}<h2>Cierres de caja</h2><div className="gridcards">{shifts.map(s => <article className="card stack" key={s.id}><h3>{s.user?.name}</h3><p>{s.closedAt && new Date(s.closedAt).toLocaleString('es-MX')}</p><p>Esperado: {formatMoney(s.expected || 0, s.currency)}</p><p>Contado: {formatMoney(s.counted || 0, s.currency)}</p><p>Diferencia: {formatMoney(s.difference || 0, s.currency)}</p><p>Efectivo: {formatMoney(s.cashTotal || 0, s.currency)} · Tarjeta: {formatMoney(s.cardTotal || 0, s.currency)} · Transferencia: {formatMoney(s.transferTotal || 0, s.currency)}</p></article>)}</div><h2>Historial de cancelaciones (últimas 200)</h2><div className="gridcards">{audits.map(a => <article key={a.id} className="card"><strong>{a.action === 'CANCEL_PAYMENT' ? 'Cobro anulado' : 'Comanda cancelada'}</strong><p>{a.reason}</p><p className="muted">{a.user.name} · {new Date(a.createdAt).toLocaleString('es-MX')}</p><small className="break-all">Referencia: {a.targetId}</small></article>)}</div>{selected && <Modal title="Anular cobro" close={() => setSelected(null)}><div className="stack"><p className="notice">Solo se permite durante el turno abierto del cobro. Devuelve el dinero fuera del sistema antes de confirmar. La venta se conserva en el historial de auditoría.</p><label>Motivo<textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={300}/></label><Alert message={error}/><button className="danger" disabled={busy || reason.trim().length < 5} onClick={async () => { setBusy(true); setError(''); try {
    await api('admin/cancel', { kind: 'payment', targetId: selected.id, reason });
    setSelected(null);
    await refresh();
}
catch (e) {
    setError(errorText(e));
}
finally {
    setBusy(false);
} }}>Confirmar anulación</button></div></Modal>}</div>; }
