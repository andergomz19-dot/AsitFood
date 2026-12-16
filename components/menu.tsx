'use client';
import { useEffect, useState, type CSSProperties } from 'react';
import { accentInk, api, ApiError, requestUUID, errorText, usePoll, type Business, type Category, type Product, type State } from './client';
import { Alert, Modal, StateBadge } from './ui';
import { formatMoney } from '@/lib/money';
type CartLine = {
    productId: string;
    name: string;
    price: number;
    quantity: number;
    note: string;
};
type Payload = {
    requestKey: string;
    mode: 'TABLE' | 'TAKEOUT';
    tableToken?: string;
    alias: string;
    items: {
        productId: string;
        quantity: number;
        note: string;
    }[];
};
type Pending = {
    payload: Payload;
};
type Confirmation = {
    folio: number;
    token: string;
};
type MenuData = {
    business: Business;
    table: {
        name: string;
        qrToken: string;
    } | null;
    categories: Category[];
};
const uuid = requestUUID;
export function Menu({ slug, tableToken }: {
    slug: string;
    tableToken?: string;
}) {
    const key = `gastro:${slug}:${tableToken || 'takeout'}`;
    const [menu, setMenu] = useState<MenuData | null>(null), [error, setError] = useState(''), [cart, setCart] = useState<CartLine[]>([]), [alias, setAlias] = useState(''), [pending, setPending] = useState<Pending | null>(null), [confirmations, setConfirmations] = useState<Confirmation[]>([]), [ready, setReady] = useState(false), [detail, setDetail] = useState<Product | null>(null), [quantity, setQuantity] = useState(1), [note, setNote] = useState(''), [cartOpen, setCartOpen] = useState(false), [status, setStatus] = useState<Confirmation | null>(null), [busy, setBusy] = useState(false), [category, setCategory] = useState('');
    useEffect(() => { try {
        const saved = JSON.parse(localStorage.getItem(key) || '{}');
        setCart(saved.cart || []);
        setAlias(saved.alias || '');
        setPending(saved.pending || null);
        setConfirmations(saved.confirmations || []);
    }
    catch { /* storage may be blocked */ } setReady(true); }, [key]);
    useEffect(() => { if (ready)
        try {
            localStorage.setItem(key, JSON.stringify({ cart, alias, pending, confirmations }));
        }
        catch { /* session remains in memory */ } }, [ready, key, cart, alias, pending, confirmations]);
    useEffect(() => { api<MenuData>(`public/${slug}/menu${tableToken ? '?table=' + encodeURIComponent(tableToken) : ''}`).then(setMenu).catch(e => setError(errorText(e))); }, [slug, tableToken]);
    async function send() { if (busy || !menu)
        return; setError(''); if (!pending && !cart.length)
        return; if (!pending && !menu.table && !alias.trim()) {
        setError('Escribe el nombre para recoger el pedido');
        return;
    } let next: Pending; try {
        next = pending || { payload: { requestKey: uuid(), mode: menu.table ? 'TABLE' : 'TAKEOUT', ...(tableToken ? { tableToken } : {}), alias: alias.trim(), items: cart.map(({ productId, quantity, note }) => ({ productId, quantity, note })) } };
    }
    catch {
        setError('No se pudo generar una clave segura de pedido');
        return;
    } setPending(next); try {
        localStorage.setItem(key, JSON.stringify({ cart, alias, pending: next, confirmations }));
    }
    catch { /* retry in memory */ } setBusy(true); try {
        const c = await api<Confirmation>(`public/${slug}/orders`, next.payload);
        const history = [c, ...confirmations.filter(x => x.token !== c.token)].slice(0, 30);
        setConfirmations(history);
        setCart([]);
        setPending(null);
        setCartOpen(false);
        setStatus(c);
        try {
            localStorage.setItem(key, JSON.stringify({ cart: [], alias, pending: null, confirmations: history }));
        }
        catch { /* no persistent browser storage */ }
    }
    catch (e) {
        if (e instanceof ApiError && [400, 404, 409].includes(e.status)) {
            setPending(null);
            try {
                localStorage.setItem(key, JSON.stringify({ cart, alias, pending: null, confirmations }));
            }
            catch { /* memory only */ }
            setError(errorText(e) + ' · Ajusta tu carrito y vuelve a enviar.');
            try {
                setMenu(await api<MenuData>(`public/${slug}/menu${tableToken ? '?table=' + encodeURIComponent(tableToken) : ''}`));
            }
            catch { /* previous menu remains */ }
        }
        else
            setError(errorText(e) + ' · Tu pedido se conserva. Reintenta el mismo envío.');
    }
    finally {
        setBusy(false);
    } }
    if (!menu)
        return <main className="shell stack"><h1>Menú digital</h1><Alert message={error}/>{!error && <p>Cargando menú…</p>}<button className="secondary" onClick={() => location.reload()}>Volver a cargar</button></main>;
    const currency = menu.business.currency;
    const total = cart.reduce((n, i) => n + i.price * i.quantity, 0);
    return <main className="shell stack" style={{ '--accent': menu.business.color, '--accent-ink': accentInk(menu.business.color) } as CSSProperties}><header className="hero"><div className="row justify-between"><div className="eyebrow">MENÚ DIGITAL / {menu.table?.name || 'Para llevar'}</div>{menu.business.logo && <img src={menu.business.logo} alt="Logotipo" className="w-20 h-20 object-contain rounded-xl bg-white p-1"/>}</div><div><h1>{menu.business.name}</h1><p>Elige tus favoritos y envía tu pedido.</p></div></header><div className="menu-powered">Powered by ASIT FOOD</div><div className="row justify-between"><h2>Explora el menú</h2>{confirmations.length > 0 && <button className="secondary" onClick={() => setStatus(confirmations[0])}>Mis pedidos ({confirmations.length})</button>}</div><div className="tabs"><button className={!category ? 'active' : 'secondary'} onClick={() => setCategory('')}>Todo</button>{menu.categories.map(c => <button key={c.id} className={category === c.id ? 'active' : 'secondary'} onClick={() => setCategory(c.id)}>{c.name}</button>)}</div><Alert message={error}/>{pending && <div className="notice">Pedido pendiente de confirmación. Abre el carrito y reintenta; no se duplicará.</div>}{menu.categories.filter(c => !category || c.id === category).map(c => <section key={c.id} className="stack"><h2>{c.name}</h2><div className="gridcards">{c.products.map(p => <article className="card stack" key={p.id}>{p.photos[0] ? <img loading="lazy" src={p.photos[0]} alt={p.name} className="product-photo"/> : <div className="product-placeholder" aria-hidden>🍽</div>}<div className="row justify-between"><h3>{p.name}</h3><strong>{formatMoney(p.price, currency)}</strong></div><p className="muted line-clamp-2">{p.description}</p><button className="primary" disabled={!p.available || !!pending || !ready} onClick={() => { setDetail(p); setQuantity(1); setNote(''); }}>{p.available ? 'Ver y agregar' : 'Agotado'}</button></article>)}</div></section>)}<div className="bottom"><button className="primary w-full max-w-lg" onClick={() => setCartOpen(true)}>Mi pedido · {cart.reduce((n, i) => n + i.quantity, 0)} productos · {formatMoney(total, currency)}</button></div>{detail && <Modal title={detail.name} close={() => setDetail(null)}><div className="stack">{detail.photos.map(p => <img className="rounded-xl w-full max-h-64 object-cover" loading="lazy" src={p} key={p} alt={detail.name}/>)}{detail.video && <video controls playsInline preload="none" src={detail.video} className="w-full rounded-xl"/>}<p>{detail.description}</p><strong>{formatMoney(detail.price, currency)}</strong><label>Cantidad<input type="number" min="1" max="99" value={quantity} onChange={e => setQuantity(Number(e.target.value))}/></label><label>Notas del platillo<textarea maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder="Ej. sin cebolla"/></label><button disabled={!Number.isInteger(quantity) || quantity < 1 || quantity > 99 || cart.length >= 100} className="primary" onClick={() => { setCart([...cart, { productId: detail.id, name: detail.name, price: detail.price, quantity, note }]); setDetail(null); }}>Agregar al pedido</button></div></Modal>}{cartOpen && <Modal title="Mi pedido" close={() => setCartOpen(false)}><div className="stack"><Alert message={error}/>{cart.map((i, index) => <div key={index} className="card stack"><div className="row justify-between"><strong>{i.name}</strong><span>{formatMoney(i.price * i.quantity, currency)}</span></div><label>Cantidad<input type="number" min="1" max="99" value={i.quantity} disabled={!!pending} onChange={e => { const n = Number(e.target.value); if (n >= 1 && n <= 99 && Number.isInteger(n))
        setCart(cart.map((x, j) => j === index ? { ...x, quantity: n } : x)); }}/></label><label>Notas<textarea disabled={!!pending} maxLength={300} value={i.note} onChange={e => setCart(cart.map((x, j) => j === index ? { ...x, note: e.target.value } : x))}/></label><button className="secondary" disabled={!!pending} onClick={() => setCart(cart.filter((_, j) => j !== index))}>Quitar</button></div>)}{!cart.length && !pending && <p>Tu carrito está vacío.</p>}<label>{menu.table ? 'Alias (opcional)' : 'Nombre para recoger'}<input value={alias} maxLength={100} disabled={!!pending} onChange={e => setAlias(e.target.value)}/></label><p className="money">{formatMoney(total, currency)}</p><p className="muted">El precio final se valida al enviar.</p><button className="primary" disabled={busy || (!cart.length && !pending)} onClick={() => void send()}>{busy ? 'Enviando…' : pending ? 'Reintentar pedido' : 'Enviar orden'}</button></div></Modal>}{status && <Modal title={`Pedido #${status.folio}`} close={() => setStatus(null)}><div className="stack"><div className="success">Tu pedido fue recibido.</div><select aria-label="Mis pedidos" value={status.token} onChange={e => setStatus(confirmations.find(c => c.token === e.target.value) || status)}>{confirmations.map(c => <option key={c.token} value={c.token}>Pedido #{c.folio}</option>)}</select><OrderStatus key={status.token} slug={slug} token={status.token}/></div></Modal>}</main>;
}
function OrderStatus({ slug, token }: {
    slug: string;
    token: string;
}) { const { data, error } = usePoll<{
    state: State;
    items: {
        name: string;
        quantity: number;
        note: string;
    }[];
}>(`public/${slug}/status/${token}`); return <><Alert message={error}/>{data ? <><StateBadge state={data.state}/>{data.items.map((i, j) => <p key={j}>{i.quantity} × {i.name} {i.note && `· ${i.note}`}</p>)}</> : <p>Consultando estado…</p>}</>; }
