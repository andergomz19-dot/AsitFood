'use client';
import { useState } from 'react';
import { api, ApiError, requestUUID, errorText, usePoll, type Account, type Business, type Payment, type Shift, type Category, type Table } from './client';
import { Alert, Modal, StateBadge } from './ui';
import { cents, formatMoney, settlement, totalOf, MAX_CENTS } from '@/lib/money';
const methodLabel = { CASH: 'Efectivo', CARD: 'Tarjeta (terminal externa)', TRANSFER: 'Transferencia' };
const live = (a: Account) => a.orders.filter(o => o.state !== 'CANCELLED');
const ready = (a: Account) => live(a).length > 0 && live(a).every(o => o.state === 'READY');
const total = (a: Account) => totalOf(live(a).flatMap(o => o.items));
export function Cash({ business }: {
    business: Business;
}) {
    const {data:board,error,refresh}=usePoll<{tables:Table[];accounts:Account[];loyaltyEnabled:boolean}>('cash/board',3000);
    const accounts=board?.accounts;
    const [loyaltyCode,setLoyaltyCode]=useState(''),[redeemOpen,setRedeemOpen]=useState(false),[redeemCode,setRedeemCode]=useState(''),[reward,setReward]=useState('');
    const shift = usePoll<Shift | null>('cash/shift');
    const [search, setSearch] = useState(''), [selected, setSelected] = useState(''), [method, setMethod] = useState<keyof typeof methodLabel>('CASH'), [received, setReceived] = useState(''), [amount, setAmount] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [receipt, setReceipt] = useState<Payment | null>(null), [closed, setClosed] = useState<Shift | null>(null), [manual, setManual] = useState(false), [manualTable,setManualTable]=useState(''), [view,setView]=useState<'ALL'|'FREE'|'PENDING'|'READY'|'TAKEOUT'>('ALL'), [receiptId, setReceiptId] = useState('');
    const account = accounts?.find(a => a.id === selected);
    const filtered = (accounts || []).filter(a => [a.reference, ...a.orders.flatMap(o => [o.alias || '', String(o.folio), `#${o.folio}`])].join(' ').toLowerCase().includes(search.toLowerCase())).sort((a, b) => Number(ready(b)) - Number(ready(a)));
    const byTable=new Map((accounts||[]).filter(a=>a.tableId).map(a=>[a.tableId,a]));
    const tableRows=(board?.tables||[]).map(t=>({table:t,account:byTable.get(t.id)}));
    const occupied=tableRows.filter(t=>t.account).length;
    const free=tableRows.length-occupied;
    const payable=(accounts||[]).filter(ready).length;
    const pending=(accounts||[]).length-payable;
    const takeout=(accounts||[]).filter(a=>a.mode==='TAKEOUT').length;
    const shownTables=tableRows.filter(({table,account})=>view!=='TAKEOUT'&&(view==='ALL'||(view==='FREE'&&!account)||(view==='READY'&&account&&ready(account))||(view==='PENDING'&&account&&!ready(account)))&&(account?filtered.some(a=>a.id===account.id):table.name.toLowerCase().includes(search.toLowerCase())));
    const shownTakeout=filtered.filter(a=>a.mode==='TAKEOUT'&&view!=='FREE'&&(view==='ALL'||view==='TAKEOUT'||(view==='READY'&&ready(a))||(view==='PENDING'&&!ready(a))));
    function openAccount(a:Account){setLoyaltyCode('');setSelected(a.id);setReceived('');setMethod('CASH');setErr('');}
    function newOrder(token=''){setManualTable(token);setManual(true);}
    const quickAmounts=account?[...new Set([total(account),Math.ceil(total(account)/5000)*5000,Math.ceil(total(account)/10000)*10000])].filter(n=>n<=MAX_CENTS):[];
    let change: number | null = null;
    if (account && method === 'CASH')
        try {
            change = settlement(total(account), method, cents(received)).change;
        }
        catch { /* insufficient */ }
    async function action(fn: () => Promise<void>) { if (busy)
        return; setBusy(true); setErr(''); setMsg(''); try {
        await fn();
    }
    catch (e) {
        setErr(errorText(e));
    }
    finally {
        setBusy(false);
    } }
    async function charge() { if (!account)
        return; await action(async () => { const p = await api<Payment>('cash/pay', { accountId: account.id, method, expectedTotal: total(account), ...(loyaltyCode.trim()?{loyaltyCode:loyaltyCode.trim().toUpperCase()}:{}), ...(method === 'CASH' ? { received: cents(received) } : {}) }); setReceiptId(p.id); setSelected(''); setReceipt({ ...p, account: { reference: account.reference, orders: live(account) }, user: { name: '' } }); await Promise.all([refresh(), shift.refresh()]); try {
        setReceipt(await api<Payment>(`cash/receipt/${p.id}`));
    }
    catch { /* payment already confirmed; initial receipt is available */ } }); }
    return <div className="stack smart-pos"><header className="pos-hero"><div><div className="eyebrow">ASIT FOOD · SMART POS</div><h1>Punto de venta</h1><p>{business.name} · {error?'Conexión interrumpida':'Actualización cada 3 segundos'}</p></div><img src="/brand/asit-food-dark.webp" alt="ASIT FOOD · Powered by ASIT TECH" className="pos-brand"/><button className="primary" disabled={!!error} onClick={()=>newOrder()}>＋ Nueva orden</button></header><Alert message={error || shift.error || err}/>{msg && <div role="status" className="success">{msg}</div>}{board?.loyaltyEnabled&&<button className="secondary" onClick={()=>{setRedeemCode('');setReward('');setRedeemOpen(true)}}>Canjear recompensa de lealtad</button>}{redeemOpen&&<Modal title="Canjear recompensa" close={()=>setRedeemOpen(false)}><div className="stack"><p>Solicita al cliente su código de canje y entrega la recompensa indicada. No es un cobro.</p><label>Código de canje<input value={redeemCode} maxLength={12} onChange={e=>setRedeemCode(e.target.value.toUpperCase())}/></label><Alert message={err}/>{reward?<div className="success">{reward}</div>:<button className="primary" disabled={busy||!!error||!/^[A-F0-9]{12}$/.test(redeemCode)} onClick={()=>void action(async()=>{const r=await api<{reward:string;points:number;folio:string}>('cash/loyalty/redeem',{code:redeemCode});setReward('Entregar: '+r.reward+' · '+r.points+' puntos · Folio '+r.folio)})}>Confirmar canje</button>}</div></Modal>}<section className="card stack"><div className="row justify-between"><h2>Turno de caja</h2><span className="badge">{shift.data ? 'Abierto' : 'Sin turno abierto'}</span></div>{shift.data ? <><div className="gridcards"><div><p className="muted">Efectivo esperado</p><strong className="money">{formatMoney(shift.data.totals.expected, shift.data.currency)}</strong></div><div><p className="muted">Tarjeta</p><strong>{formatMoney(shift.data.totals.CARD, shift.data.currency)}</strong></div><div><p className="muted">Transferencia</p><strong>{formatMoney(shift.data.totals.TRANSFER, shift.data.currency)}</strong></div></div><form className="row" onSubmit={e => { e.preventDefault(); void action(async () => { const s = await api<Shift>('cash/close', { counted: cents(amount) }); setClosed(s); setAmount(''); await shift.refresh(); }); }}><label className="flex-1">Efectivo contado<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required placeholder="0.00"/></label><button className="secondary" disabled={busy}>Cerrar turno</button></form></> : <form className="row" onSubmit={e => { e.preventDefault(); void action(async () => { await api('cash/open', { opening: cents(amount) }); setAmount(''); await shift.refresh(); setMsg('Turno abierto'); }); }}><label className="flex-1">Fondo inicial<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required placeholder="0.00"/></label><button className="primary" disabled={busy}>Abrir turno</button></form>}</section><section aria-label="Resumen de mesas" className="pos-stats"><div className="pos-stat free"><span>Mesas libres</span><strong>{board?free:'—'}</strong></div><div className="pos-stat occupied"><span>Mesas con cuenta</span><strong>{board?occupied:'—'}</strong></div><div className="pos-stat ready"><span>Listas para cobrar</span><strong>{board?payable:'—'}</strong></div><div className="pos-stat pending"><span>Cuentas pendientes</span><strong>{board?pending:'—'}</strong></div><div className="pos-stat takeout"><span>Para llevar</span><strong>{board?takeout:'—'}</strong></div></section><div className="row justify-between"><h2>Cuentas activas ({filtered.length})</h2>{receiptId && <button className="secondary" onClick={() => void action(async () => setReceipt(await api<Payment>(`cash/receipt/${receiptId}`)))}>Último comprobante</button>}</div><label>Buscar por mesa, alias o folio<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Ej. Mesa 01 o #12"/></label><nav className="tabs pos-filters" aria-label="Filtrar cuentas">{([['ALL','Todas'],['FREE','Libres'],['PENDING','Pendientes'],['READY','Para cobrar'],['TAKEOUT','Para llevar']] as const).map(([id,label])=><button key={id} aria-pressed={view===id} className={view===id?'active':'secondary'} onClick={()=>setView(id)}>{label}</button>)}</nav>
    {!board && !error && <p className="card">Cargando mesas y cuentas…</p>}
    {error && <p className="notice" role="status">Se muestra la última información disponible. Reconecta antes de abrir o cobrar una cuenta.</p>}
    {view!=='TAKEOUT' && <section className="stack" aria-label="Tablero de mesas"><div className="row justify-between"><h2>Mapa de mesas</h2><small className="muted">{occupied}/{tableRows.length} con cuenta activa</small></div><div className="pos-table-grid">{shownTables.map(({table,account:a})=>a?<AccountTile key={table.id} account={a} onClick={()=>openAccount(a)} tableName={table.name}/>:<button key={table.id} className="pos-tile free" disabled={!!error} onClick={()=>newOrder(table.qrToken)}><span className="pos-state">Libre</span><strong>{table.name}</strong><span className="muted">Sin cuenta activa</span><span className="pos-tile-action">＋ Nueva orden</span></button>)}</div>{board&&!shownTables.length&&<p className="muted">No hay mesas para este filtro.</p>}</section>}
    {view!=='FREE' && <section className="stack" aria-label="Pedidos para llevar"><h2>Pedidos para llevar</h2><div className="pos-table-grid">{shownTakeout.map(a=><AccountTile key={a.id} account={a} onClick={()=>openAccount(a)}/>)}</div>{board&&!shownTakeout.length&&<p className="muted">No hay pedidos para llevar en este filtro.</p>}</section>}
    {accounts && !filtered.length && <div className="card muted">No hay cuentas activas que coincidan.</div>}{account && <Modal title={`Cuenta · ${account.reference}`} close={() => setSelected('')}><div className="stack">{live(account).map(o => <div className="card stack" key={o.id}><div className="row justify-between"><strong>Comanda #{o.folio} {o.alias}</strong><StateBadge state={o.state}/></div>{o.items.map(i => <div key={i.id} className="row justify-between"><span>{i.quantity} × {i.name}</span><strong>{formatMoney(i.unitPrice * i.quantity, account.currency)}</strong></div>)}</div>)}<div className="divider"><p>Total a pagar</p><p className="money">{formatMoney(total(account), account.currency)}</p></div>{!ready(account) && <div className="notice">Hay comandas pendientes. No se puede cerrar la cuenta.</div>}{!shift.data && <div className="notice">Abre un turno antes de cobrar.</div>}{board?.loyaltyEnabled&&<label>Código de visita (opcional)<input value={loyaltyCode} maxLength={12} onChange={e=>setLoyaltyCode(e.target.value.toUpperCase())} placeholder="Código del cliente"/></label>}<label>Método de pago<select value={method} onChange={e => setMethod(e.target.value as keyof typeof methodLabel)}>{Object.entries(methodLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>{method === 'CASH' ? <><label>Monto recibido<input inputMode="decimal" value={received} onChange={e => setReceived(e.target.value)} placeholder="0.00"/></label><div className="row pos-quick" aria-label="Importes rápidos">{quickAmounts.map(n=><button className="secondary" key={n} onClick={()=>setReceived((n/100).toFixed(2))}>{n===total(account)?"Importe exacto":formatMoney(n,account.currency)}</button>)}</div><div className="card pos-change"><p>Cambio</p><p className="money">{change === null ? 'Importe insuficiente' : formatMoney(change, account.currency)}</p></div></> : <p className="notice">Confirma que el pago fue recibido fuera de la plataforma. No se procesa ni almacena información bancaria.</p>}<Alert message={err}/><button className="primary" disabled={busy || !!error || !!shift.error || !ready(account) || !shift.data || (method === 'CASH' && change === null)} onClick={() => void charge()}>Confirmar cobro</button></div></Modal>}{selected && !account && <div className="notice">La cuenta ya no está activa. <button className="secondary" onClick={() => setSelected('')}>Cerrar</button></div>}{receipt && <Modal title="Comprobante de venta" close={() => setReceipt(null)}><div className="receipt stack"><h2>{business.name}</h2><p>Comprobante interno, no fiscal</p><p>Cuenta: {receipt.account.reference} · {new Date(receipt.createdAt).toLocaleString('es-MX')}</p><p>Folio de pago: {receipt.id}</p>{receipt.voidedAt && <p className="error">CANCELADO</p>}{receipt.account.orders?.flatMap(o => o.items).map(i => <div key={i.id} className="row justify-between"><span>{i.quantity} × {i.name}</span><strong>{formatMoney(i.unitPrice * i.quantity, receipt.currency)}</strong></div>)}<p>Total: <strong className="money">{formatMoney(receipt.total, receipt.currency)}</strong></p><p>{methodLabel[receipt.method]} · Recibido {formatMoney(receipt.received, receipt.currency)} · Cambio {formatMoney(receipt.change, receipt.currency)}</p><button className="primary no-print" onClick={() => window.print()}>Imprimir comprobante</button></div></Modal>}{closed && <Modal title="Cierre de caja" close={() => setClosed(null)}><div className="stack"><p>Fondo inicial: {formatMoney(closed.opening, closed.currency)}</p><p>Ventas efectivo: {formatMoney(closed.cashTotal || 0, closed.currency)}</p><p>Tarjeta: {formatMoney(closed.cardTotal || 0, closed.currency)}</p><p>Transferencia: {formatMoney(closed.transferTotal || 0, closed.currency)}</p><p>Efectivo esperado: {formatMoney(closed.expected || 0, closed.currency)}</p><p>Efectivo contado: {formatMoney(closed.counted || 0, closed.currency)}</p><p className="money">Diferencia: {formatMoney(closed.difference || 0, closed.currency)}</p><button className="secondary" onClick={() => window.print()}>Imprimir cierre</button></div></Modal>}{manual && <ManualOrder initialTable={manualTable} currency={business.currency} close={() => setManual(false)} done={() => { setManual(false); void refresh(); setMsg('Comanda enviada a cocina'); }}/>}</div>;
}
function AccountTile({account:a,onClick,tableName}:{account:Account;onClick:()=>void;tableName?:string}){
    const isReady=ready(a);
    const elapsed=Math.max(0,Math.floor((Date.now()-Date.parse(a.createdAt))/60000));
    const duration=elapsed>=60?Math.floor(elapsed/60)+' h '+elapsed%60+' min':elapsed+' min';
    return <button className={'pos-tile '+(isReady?'ready':'pending')} onClick={onClick}><span className="pos-state">{isReady?'Lista para cobrar':'Platillos pendientes'}</span><strong>{tableName||a.reference}</strong><span className="muted">{live(a).length} comandas · {duration} desde apertura</span><span className="muted pos-folios">{live(a).map(o=>'#'+o.folio).join(', ')}</span><span className="money">{formatMoney(total(a),a.currency)}</span><span className="pos-tile-action">{isReady?'Cobrar cuenta':'Ver cuenta'} ›</span></button>;
}
function ManualOrder({ initialTable, currency, close, done }: {
    initialTable: string;
    currency: string;
    close: () => void;
    done: () => void;
}) { const { data, error } = usePoll<{
    tables: Table[];
    categories: Category[];
}>('cash/catalog', 15000); const [table, setTable] = useState(initialTable), [alias, setAlias] = useState(''), [items, setItems] = useState<{
    productId: string;
    quantity: number;
    note: string;
}[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [key, setKey] = useState(''); const products = data?.categories.flatMap(c => c.products) || []; return <Modal title="Nueva orden desde caja" close={close}><div className="stack"><Alert message={error || err}/><label>Mesa o para llevar<select disabled={!!key} value={table} onChange={e => setTable(e.target.value)}><option value="">Para llevar</option>{data?.tables.map(t => <option key={t.qrToken} value={t.qrToken}>{t.name}</option>)}</select></label><label>{table ? 'Alias opcional' : 'Nombre de referencia'}<input disabled={!!key} value={alias} onChange={e => setAlias(e.target.value)}/></label><div className="gridcards">{products.map(p => <button key={p.id} disabled={!!key || items.length >= 100} className="secondary" onClick={() => setItems([...items, { productId: p.id, quantity: 1, note: '' }])}>{p.name} · {formatMoney(p.price, currency)}</button>)}</div>{items.map((i, j) => <div key={j} className="card stack"><strong>{products.find(p => p.id === i.productId)?.name}</strong><label>Cantidad<input disabled={!!key} type="number" min="1" max="99" value={i.quantity} onChange={e => setItems(items.map((x, k) => k === j ? { ...x, quantity: Number(e.target.value) } : x))}/></label><label>Notas<input disabled={!!key} maxLength={300} value={i.note} onChange={e => setItems(items.map((x, k) => k === j ? { ...x, note: e.target.value } : x))}/></label><button disabled={!!key} className="secondary" onClick={() => setItems(items.filter((_, k) => k !== j))}>Quitar</button></div>)}<button className="primary" disabled={busy || !items.length || (!table && !alias.trim())} onClick={async () => { setBusy(true); setErr(''); try {
    const requestKey = key || requestUUID();
    setKey(requestKey);
    await api('cash/order', { requestKey, mode: table ? 'TABLE' : 'TAKEOUT', ...(table ? { tableToken: table } : {}), alias, items });
    done();
}
catch (e) {
    if (e instanceof ApiError && [400, 404, 409].includes(e.status))
        setKey('');
    setErr(errorText(e));
}
finally {
    setBusy(false);
} }}>{key ? 'Reintentar envío' : 'Enviar a cocina'}</button></div></Modal>; }
