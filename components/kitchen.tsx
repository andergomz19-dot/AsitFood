'use client';
import { useState } from 'react';
import { api, errorText, usePoll, states, type Order, type State } from './client';
import { Alert, Modal, StateBadge } from './ui';
export function Kitchen({ admin }: {
    admin: boolean;
}) { const { data, error, refresh } = usePoll<Order[]>('kitchen', 3000); const [filter, setFilter] = useState('ALL'), [column, setColumn] = useState<State>('NEW'), [selected, setSelected] = useState(''), [actionError, setActionError] = useState(''), [busy, setBusy] = useState(false), [reason, setReason] = useState(''); const order = data?.find(o => o.id === selected); const visible = (data || []).filter(o => filter === 'ALL' || o.account.mode === filter); async function advance(state: 'PREPARING' | 'READY') { if (!order)
    return; setBusy(true); setActionError(''); try {
    await api('kitchen/state', { id: order.id, state });
    await refresh();
    setSelected('');
}
catch (e) {
    setActionError(errorText(e));
}
finally {
    setBusy(false);
} } async function cancel() { if (!order)
    return; setBusy(true); try {
    await api('admin/cancel', { kind: 'order', targetId: order.id, reason });
    await refresh();
    setSelected('');
    setReason('');
}
catch (e) {
    setActionError(errorText(e));
}
finally {
    setBusy(false);
} } return <div className="stack"><div className="row justify-between"><div><div className="eyebrow">Producción de alimentos</div><h1>Comandas de cocina</h1></div><span role="status" className={error ? 'notice' : 'badge'}>{error ? 'Sin conexión o servicio no disponible' : 'Actualización cada 3 s'}</span></div><Alert message={error && `No se pudo actualizar. Se conserva la última vista: ${error}`}/><div className="row"><label>Tipo de pedido<select value={filter} onChange={e => setFilter(e.target.value)}><option value="ALL">Todos</option><option value="TABLE">En mesa</option><option value="TAKEOUT">Para llevar</option></select></label><button className="secondary" onClick={() => void refresh()}>Actualizar</button></div><div className="tabs mobile-only">{(['NEW', 'PREPARING', 'READY'] as State[]).map(s => <button key={s} className={column === s ? 'active' : 'secondary'} onClick={() => setColumn(s)}>{states[s]} ({visible.filter(o => o.state === s).length})</button>)}</div><div className="board">{(['NEW', 'PREPARING', 'READY'] as State[]).map(s => <section key={s} className="column" data-hidden={column !== s}><div className="row justify-between"><StateBadge state={s}/><b>{visible.filter(o => o.state === s).length}</b></div>{visible.filter(o => o.state === s).map(o => <button key={o.id} className="ordercard" onClick={() => { setSelected(o.id); setActionError(''); setReason(''); }}><div className="row justify-between"><span className="eyebrow">#{o.folio}</span><span className="badge">{o.account.mode === 'TAKEOUT' ? 'Para llevar' : 'En mesa'}</span></div><strong>{o.account.reference}</strong>{o.alias && o.alias !== o.account.reference && <p>{o.alias}</p>}<p className="muted">{o.items.reduce((n, i) => n + i.quantity, 0)} productos · {Math.max(0, Math.floor((Date.now() - Date.parse(o.createdAt)) / 60000))} min</p></button>)}</section>)}</div>{selected && order && <Modal title={`Orden #${order.folio}`} close={() => setSelected('')}><div className="stack"><div className="row"><StateBadge state={order.state}/><strong>{order.account.reference}</strong><span>{order.alias}</span></div>{order.items.map(i => <div key={i.id} className="card"><h2>{i.quantity} × {i.name}</h2>{i.note && <p className="notice">{i.note}</p>}</div>)}<Alert message={actionError}/>{order.state === 'NEW' && <button className="primary" disabled={busy} onClick={() => void advance('PREPARING')}>Iniciar preparación</button>}{order.state === 'PREPARING' && <button className="primary" disabled={busy} onClick={() => void advance('READY')}>Orden lista</button>}{admin && <details className="divider"><summary>Cancelar comanda (Admin)</summary><div className="stack mt-3"><label>Motivo<textarea value={reason} onChange={e => setReason(e.target.value)}/></label><button className="danger" disabled={busy || reason.trim().length < 5} onClick={() => void cancel()}>Confirmar cancelación</button></div></details>}</div></Modal>}{selected && !order && <div className="notice">La comanda dejó de estar activa. <button className="secondary" onClick={() => setSelected('')}>Cerrar</button></div>}</div>; }
