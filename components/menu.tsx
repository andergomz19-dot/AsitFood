'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { accentInk, fireAccent, api, ApiError, requestUUID, errorText, usePoll, type Business, type Category, type Product, type State, type DeliveryState,deliveryLabels } from './client';
import { Alert, Modal, StateBadge } from './ui';
import { formatMoney } from '@/lib/money';
import {Loyalty} from './loyalty';
type CartLine = {
    productId: string;
    name: string;
    price: number;
    quantity: number;
    note: string;
    suggestedBy?: string;
};
type Payload = {
    requestKey: string;
    mode: 'TABLE' | 'TAKEOUT';
    tableToken?: string;
    alias: string;
    delivery?:{phone:string;address:string;instructions:string;consent:true;postalCode?:string;expectedFee?:number;scheduledAt?:string};
    items: {
        productId: string;
        quantity: number;
        note: string;
        suggestedBy?: string;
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
    business: Business & {loyaltyEnabled?:boolean;deliveryEnabled?:boolean;deliveryZones?:{name:string;postalCodes:string[];fee:number}[]};
    table: {
        name: string;
        qrToken: string;
    } | null;
    categories: Category[];
};
const uuid = requestUUID;
function centralOptions(p: Product | null) {
    if (!p) return [];
    if (p.name.startsWith('Chocolate Turín o Turín semiamargo')) return ['Turín clásico', 'Turín semiamargo'];
    if (p.name.includes('frío o frappé')) return ['Frío', 'Frappé'];
    const flavors = p.description.split('Sabores: ')[1];
    return flavors ? flavors.replace(/\.$/, '').split(/, | y /).map(x => x.charAt(0).toUpperCase() + x.slice(1)) : [];
}
export function Menu({ slug, tableToken }: {
    slug: string;
    tableToken?: string;
}) {
    const key = `gastro:${slug}:${tableToken || 'takeout'}`;
    const featureRail = useRef<HTMLDivElement>(null);
    const [loyaltyOpen,setLoyaltyOpen]=useState(false);
    const [home,setHome]=useState(false),[phone,setPhone]=useState(''),[address,setAddress]=useState(''),[instructions,setInstructions]=useState(''),[consent,setConsent]=useState(false),[postal,setPostal]=useState(''),[schedule,setSchedule]=useState('');
    const central = slug === 'la-central-ayuntamiento' || slug === 'la-central-iztacalco';
    const [choice, setChoice] = useState('');
    const [menu, setMenu] = useState<MenuData | null>(null), [error, setError] = useState(''), [cart, setCart] = useState<CartLine[]>([]), [alias, setAlias] = useState(''), [pending, setPending] = useState<Pending | null>(null), [confirmations, setConfirmations] = useState<Confirmation[]>([]), [ready, setReady] = useState(false), [detail, setDetail] = useState<Product | null>(null), [quantity, setQuantity] = useState(1), [note, setNote] = useState(''), [cartOpen, setCartOpen] = useState(false), [status, setStatus] = useState<Confirmation | null>(null), [busy, setBusy] = useState(false), [category, setCategory] = useState(''), [query, setQuery] = useState('');
    useEffect(() => { try {
        const saved = JSON.parse(localStorage.getItem(key) || '{}');
        setCart(saved.cart || []);
        setAlias(saved.alias || '');
        const pendingDelivery=JSON.parse(sessionStorage.getItem(key+':delivery')||'null') as Pending|null;setPending(pendingDelivery||saved.pending||null);if(pendingDelivery?.payload.delivery){setHome(true);setPhone(pendingDelivery.payload.delivery.phone);setAddress(pendingDelivery.payload.delivery.address);setInstructions(pendingDelivery.payload.delivery.instructions);setConsent(true);setPostal(pendingDelivery.payload.delivery.postalCode||'');const date=pendingDelivery.payload.delivery.scheduledAt;if(date){const dt=new Date(date);setSchedule(new Date(+dt-dt.getTimezoneOffset()*60000).toISOString().slice(0,16));}}
        setConfirmations(saved.confirmations || []);
    }
    catch { /* storage may be blocked */ } setReady(true); }, [key]);
    useEffect(() => { if (ready)
        try {
            localStorage.setItem(key, JSON.stringify({ cart, alias, pending:pending?.payload.delivery?null:pending, confirmations }));
        }
        catch { /* session remains in memory */ } }, [ready, key, cart, alias, pending, confirmations]);
    useEffect(() => { api<MenuData>(`public/${slug}/menu${tableToken ? '?table=' + encodeURIComponent(tableToken) : ''}`).then(setMenu).catch(e => setError(errorText(e))); }, [slug, tableToken]);
    const zones=menu?.business.deliveryZones||[];const zone=zones.find(z=>z.postalCodes.includes(postal));const fee=pending?.payload.delivery?.expectedFee??zone?.fee??0;
    async function send() { if (busy || !menu)
        return; setError(''); if (!pending && !cart.length)
        return; if (!pending && !menu.table && !alias.trim()) {
        setError(home?'Escribe el nombre de quien recibe el pedido':'Escribe el nombre para recoger el pedido');
        return;
    } if(!pending&&home&&!menu.table&&(!menu.business.deliveryEnabled||!consent||!/^\+[1-9]\d{7,14}$/.test(phone.replace(/[\s()-]/g,''))||address.trim().length<8)){setError('Completa teléfono internacional, domicilio y consentimiento');return;} if(!pending&&home&&!menu.table&&zones.length&&!zone){setError('Código postal fuera de cobertura');return;} let next: Pending; try {
        next = pending || { payload: { requestKey: uuid(), mode: menu.table ? 'TABLE' : 'TAKEOUT', ...(tableToken ? { tableToken } : {}), alias: alias.trim(), ...(home&&!menu.table?{delivery:{phone:phone.replace(/[\s()-]/g,''),address:address.trim(),instructions:instructions.trim(),consent:true as const,...(postal?{postalCode:postal}:{}),expectedFee:fee,...(schedule?{scheduledAt:new Date(schedule).toISOString()}: {})}}:{}), items: cart.map(({ productId, quantity, note, suggestedBy }) => ({ productId, quantity, note, ...(suggestedBy ? {suggestedBy}: {}) })) } };
    }
    catch {
        setError('No se pudo generar una clave segura de pedido');
        return;
    } setPending(next); try {
        if(next.payload.delivery)sessionStorage.setItem(key+':delivery',JSON.stringify(next));localStorage.setItem(key, JSON.stringify({ cart, alias, pending:next.payload.delivery?null:next, confirmations }));
    }
    catch { /* retry in memory */ } setBusy(true); try {
        const c = await api<Confirmation>(`public/${slug}/orders`, next.payload);
        const history = [c, ...confirmations.filter(x => x.token !== c.token)].slice(0, 30);
        setConfirmations(history);
        setCart([]);
        setPending(null);setPhone('');setAddress('');setInstructions('');setConsent(false);setPostal('');setSchedule('');
        setCartOpen(false);
        setStatus(c);
        try {
            sessionStorage.removeItem(key+':delivery');localStorage.setItem(key, JSON.stringify({ cart: [], alias, pending: null, confirmations: history }));
        }
        catch { /* no persistent browser storage */ }
    }
    catch (e) {
        if (e instanceof ApiError && [400, 404, 409].includes(e.status)) {
            setPending(null);
            try {
                sessionStorage.removeItem(key+':delivery');localStorage.setItem(key, JSON.stringify({ cart, alias, pending: null, confirmations }));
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
    const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const search = normalize(query.trim());
    const categories = menu.categories.filter(c => !category || c.id === category).map(c => ({ ...c, products: c.products.filter(p => !search || normalize(p.name + ' ' + p.description + ' ' + c.name).includes(search)) })).filter(c => c.products.length);
    const cover = menu.categories.flatMap(c => c.products).find(p => p.available && p.photos.length)?.photos[0];
    const brand = menu.business.color;
    const accent = fireAccent(brand,menu.business.menuAccent);
    const count = cart.reduce((n,i) => n + i.quantity, 0);
    const allProducts=menu.categories.flatMap(c=>c.products);
    const suggestions: {product:Product;source:string}[]=[];
    for(const line of cart){const source=allProducts.find(p=>p.id===line.productId && p.available);for(const id of source?.recommendationIds || []){const product=allProducts.find(p=>p.id===id && p.available);if(product && !cart.some(x=>x.productId===id) && !suggestions.some(x=>x.product.id===id))suggestions.push({product,source:line.productId});}}
    function addSuggestion(p:Product,source:string){if(pending||busy)return;setCart(prev=>prev.length>=100||prev.some(x=>x.productId===p.id)||!prev.some(x=>x.productId===source)?prev:[...prev,{productId:p.id,name:p.name,price:p.price,quantity:1,note:'',suggestedBy:source}]);}
    const availableWithPhotos = menu.categories.flatMap(c=>c.products).filter(p=>p.available && p.photos.length);
    const categoryPicks = menu.categories.flatMap(c=>c.products.filter(p=>p.available && p.photos.length).slice(0,1));
    const featured = central ? ["Latte","Frappé Gansito","Matcha raspberry","Chamoyada","Chocolate con bombones","Soda italiana"].map(n=>availableWithPhotos.find(p=>p.name===n+" · Mediano")).filter((p):p is Product=>!!p) : [...categoryPicks,...availableWithPhotos.filter(p=>!categoryPicks.some(x=>x.id===p.id))].slice(0,6);
    function moveFeatures(direction: number) {
        const rail=featureRail.current;
        if(rail) rail.scrollBy({left:direction*rail.clientWidth*.85,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    }
    const options = central ? centralOptions(detail) : [];
    const choiceLabel = detail?.name.includes('frío o frappé') ? 'Preparación' : 'Sabor';
    const prefix = options.length && choice ? choiceLabel + ': ' + choice : '';
    const fullNote = [prefix,note].filter(Boolean).join(' · ');
    function openProduct(p: Product) { setDetail(p); setChoice(""); setQuantity(1); setNote(''); }
    return <main className="food-menu" style={{ '--accent': accent, '--accent-ink': accentInk(accent), '--food-brand': brand } as CSSProperties}>
      <header id="menu-inicio" className="food-hero" style={cover ? { backgroundImage: 'linear-gradient(100deg, rgba(8,8,8,.94), rgba(8,8,8,.65)), url(' + JSON.stringify(cover) + ')' } : undefined}>
        <div className="food-hero-top"><span className="food-location">{menu.table?.name || 'Para llevar'}</span>{menu.business.loyaltyEnabled&&<button className="food-profile-top" onClick={()=>setLoyaltyOpen(true)}>Mi perfil</button>}<button className="food-cart-top" aria-label="Abrir carrito" onClick={() => setCartOpen(true)}>🛒 <span>{count}</span></button></div>
        <div className="food-identity">{menu.business.logo && <img src={menu.business.logo} alt={menu.business.name} style={central?{background:"white",objectFit:"contain",padding:4}:undefined} className="food-logo" decoding="async"/>}<h1>{menu.business.name}</h1>{menu.business.menuWelcome && <p>{menu.business.menuWelcome}</p>}</div>
      </header>
      {menu.business.loyaltyEnabled&&<section className="loyalty-banner"><div><strong>Club de lealtad</strong><p>Gana 5 puntos por cada 100 {menu.business.currency} de consumo.</p></div><button className="primary" onClick={()=>setLoyaltyOpen(true)}>Mis puntos</button></section>}
      {loyaltyOpen&&<Loyalty slug={slug} currency={menu.business.currency} close={()=>setLoyaltyOpen(false)}/>}
      <div className="food-sticky">
        <label className="food-search"><span aria-hidden="true">⌕</span><input aria-label={central?"Buscar en el menú":"Buscar platillo"} type="search" placeholder={central?"Buscar bebida, sabor o postre":"Buscar platillo..."} value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <nav className="food-categories" aria-label="Categorías del menú"><button className={!category ? 'active' : 'secondary'} aria-pressed={!category} onClick={() => setCategory('')}>Todo</button>{menu.categories.map(c=><button key={c.id} className={category === c.id ? 'active' : 'secondary'} aria-pressed={category === c.id} onClick={()=>setCategory(c.id)}>{c.name}</button>)}</nav>
      </div>
      <div id="menu-productos" className="food-content stack"><div className="row justify-between"><h2>Explora el menú</h2><span className="muted text-sm">{categories.reduce((n,c)=>n+c.products.length,0)} opciones</span></div>
      <Alert message={error}/>{pending && <div className="notice">Pedido pendiente de confirmación. Abre el carrito y reintenta; no se duplicará.</div>}
      {menu.business.menuFeatured !== false && !search && !category && featured.length>0 && <section className="food-featured" aria-label="Especialidades recomendadas">
        <div className="food-featured-heading"><div><span className="food-featured-kicker">Descubre algo delicioso</span><h2>Selección de la casa</h2><p>Explora una selección de nuestro menú.</p></div><div className="food-featured-controls"><button className="secondary" aria-label="Anterior recomendación" onClick={()=>moveFeatures(-1)}>‹</button><button className="secondary" aria-label="Siguiente recomendación" onClick={()=>moveFeatures(1)}>›</button></div></div>
        <div ref={featureRail} className="food-featured-rail" tabIndex={0} aria-label="Carrusel de platillos">{featured.map(p=><div className="food-featured-card" key={p.id}><img src={p.photos[0]} alt={p.name} loading="lazy" decoding="async"/><div className="food-featured-info"><span className="food-featured-kicker">Recomendación{p.aiPhotos?.includes(p.photos[0])?' · Imagen ilustrativa IA':''}</span><h3>{p.name}</h3><strong>{formatMoney(p.price,currency)}</strong><button className="primary" aria-label={'Elegir '+p.name} disabled={!!pending || !ready} onClick={()=>openProduct(p)}>Elegir platillo <span aria-hidden="true">＋</span></button></div></div>)}</div>
      </section>}
      {!categories.length && <p className="food-empty">No encontramos platillos. Prueba otra búsqueda o categoría.</p>}
      {categories.map(c => <section key={c.id} className="food-section"><div className="food-section-title"><h2>{c.name}</h2><span>{c.products.length}</span></div><div className="food-grid">{c.products.map(p => <article className="food-card" key={p.id}>
        <div className="food-media">{p.photos[0] ? <img loading="lazy" decoding="async" src={p.photos[0]} alt={p.name} className="product-photo"/> : <div className="food-placeholder" aria-label="Sin fotografía">🍽</div>}{p.aiPhotos?.includes(p.photos[0])&&<span className="studio-image-label">Ilustración IA</span>}{!p.available && <span className="food-sold">{central && !p.price ? "Próximamente" : "Agotado"}</span>}{p.photos.length>1 && <span className="food-photo-count">{p.photos.length} fotos</span>}</div>
        <div className="food-card-body"><h3>{p.name}</h3><p className="food-description">{p.description}</p><strong className="food-price">{central && !p.available && !p.price ? "Precio por confirmar" : formatMoney(p.price,currency)}</strong><button className="primary food-add" disabled={!p.available || !!pending || !ready} onClick={()=>openProduct(p)}>{p.available ? 'Ver y agregar' : central && !p.price ? 'Próximamente' : 'Agotado'}{p.available && <span aria-hidden="true">＋</span>}</button></div>
      </article>)}</div></section>)}
      {allProducts.some(p=>p.photos.some(photo=>p.aiPhotos?.includes(photo)))&&<p className="muted text-sm">Las imágenes identificadas como ilustraciones IA son representaciones visuales, no fotografías del producto real.</p>}<div className="food-credit">Powered by ASIT FOOD · ASIT TECH</div></div>
      <div className="bottom food-bottom"><nav aria-label="Navegación del menú" className="food-bottom-nav"><button className="secondary" onClick={()=>document.getElementById('menu-inicio')?.scrollIntoView({behavior:'smooth'})}><span aria-hidden="true">⌂</span>Inicio</button><button className="secondary" onClick={()=>document.getElementById('menu-productos')?.scrollIntoView({behavior:'smooth'})}><span aria-hidden="true">☷</span>Menú</button><button className="secondary" onClick={()=>confirmations.length ? setStatus(confirmations[0]) : setCartOpen(true)}><span aria-hidden="true">◎</span>Mis pedidos</button>{menu.business.loyaltyEnabled&&<button className="secondary" onClick={()=>setLoyaltyOpen(true)}><span aria-hidden="true">♙</span>Perfil</button>}</nav><button className="primary food-checkout" onClick={()=>setCartOpen(true)}><span aria-hidden="true">🛒</span><span>Mi pedido · {count} productos <small>{formatMoney(total,currency)}</small></span><span aria-hidden="true">›</span></button></div>{detail && <Modal title={detail.name} close={() => setDetail(null)}><div className="stack">{detail.photos.map(p => <figure key={p}><img className="rounded-xl w-full max-h-64 object-cover" loading="lazy" src={p} alt={detail.name}/>{detail.aiPhotos?.includes(p)&&<figcaption className="muted text-sm">Imagen ilustrativa generada por IA</figcaption>}</figure>)}{detail.video && <video controls playsInline preload="none" src={detail.video} className="w-full rounded-xl"/>}<p>{central ? detail.description.split(' Sabores: ')[0] : detail.description}</p>
        {options.length > 0 && <label>{choiceLabel}<select value={choice} required onChange={e=>setChoice(e.target.value)}>
        <option value="">Elige una opción</option>{options.map(x=><option key={x} value={x}>{x}</option>)}
        </select></label>}<strong>{formatMoney(detail.price, currency)}</strong><label>Cantidad<input type="number" min="1" max="99" value={quantity} onChange={e => setQuantity(Number(e.target.value))}/></label><label>{central?'Notas para la barra':'Notas del platillo'}<textarea maxLength={prefix ? 297-prefix.length : 300} value={note} onChange={e => setNote(e.target.value)} placeholder={central?'Ej. sin azúcar':'Ej. sin cebolla'}/></label><button disabled={(options.length > 0 && !choice) || fullNote.length > 300 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99 || cart.length >= 100} className="primary" onClick={() => { setCart([...cart, { productId: detail.id, name: detail.name, price: detail.price, quantity, note:fullNote }]); setDetail(null); }}>Agregar al pedido</button></div></Modal>}{cartOpen && <Modal title="Mi pedido" close={() => setCartOpen(false)}><div className="stack"><Alert message={error}/>{cart.map((i, index) => <div key={index} className="card stack"><div className="row justify-between"><strong>{i.name}</strong><span>{formatMoney(i.price * i.quantity, currency)}</span></div><label>Cantidad<input type="number" min="1" max="99" value={i.quantity} disabled={!!pending} onChange={e => { const n = Number(e.target.value); if (n >= 1 && n <= 99 && Number.isInteger(n))
        setCart(cart.map((x, j) => j === index ? { ...x, quantity: n } : x)); }}/></label><label>Notas<textarea disabled={!!pending} maxLength={300} value={i.note} onChange={e => setCart(cart.map((x, j) => j === index ? { ...x, note: e.target.value } : x))}/></label><button className="secondary" disabled={!!pending} onClick={() => setCart(cart.filter((_, j) => j !== index))}>Quitar</button></div>)}{!cart.length && !pending && <p>Tu carrito está vacío.</p>}{!pending && suggestions.length>0 && <section className="upsell-section" aria-label="Complementa tu pedido"><div><span className="food-featured-kicker">Un toque extra</span><h2>Complementa tu pedido</h2><p className="muted text-sm">Opcional, tú eliges qué agregar.</p></div>{suggestions.slice(0,4).map(({product:p,source})=><div className="upsell-card" key={p.id}>{p.photos[0] && <img src={p.photos[0]} alt="" loading="lazy"/>}<div><strong>{p.name}</strong><p className="food-price">{formatMoney(p.price,currency)}</p></div><button className="primary" aria-label={'Agregar complemento '+p.name} disabled={busy||cart.length>=100} onClick={()=>addSuggestion(p,source)}>＋</button></div>)}</section>}{!menu.table&&(menu.business.deliveryEnabled||pending?.payload.delivery)&&<section className="card stack"><h3>¿Cómo recibirás tu pedido?</h3><label><input type="radio" name="delivery-mode" checked={!home} disabled={!!pending||busy} onChange={()=>setHome(false)}/> Recoger en el negocio</label><label><input type="radio" name="delivery-mode" checked={home} disabled={!!pending||busy||!menu.business.deliveryEnabled} onChange={()=>setHome(true)}/> Entrega a domicilio</label>{home&&<><label>WhatsApp o teléfono con código de país<input type="tel" placeholder="+52..." maxLength={25} value={phone} disabled={!!pending||busy} onChange={e=>setPhone(e.target.value)}/></label><label>Domicilio completo<textarea maxLength={400} value={address} disabled={!!pending||busy} onChange={e=>setAddress(e.target.value)} placeholder="Calle, número, colonia, municipio y CP"/></label><label>Código postal<input inputMode="numeric" maxLength={5} value={postal} disabled={!!pending||busy} onChange={e=>setPostal(e.target.value.replace(/\D/g,''))}/></label>{zones.length>0&&<p>{zone?zone.name+' · Envío '+formatMoney(fee,currency):'Ingresa un código postal dentro de cobertura'}</p>}<label>Programar entrega (opcional)<input type="datetime-local" value={schedule} disabled={!!pending||busy} onChange={e=>setSchedule(e.target.value)}/></label><p className="muted">Horario solicitado, sujeto a confirmación del negocio.</p><label>Referencias (opcional)<textarea maxLength={300} value={instructions} disabled={!!pending||busy} onChange={e=>setInstructions(e.target.value)}/></label><label><input type="checkbox" checked={consent} disabled={!!pending||busy} onChange={e=>setConsent(e.target.checked)}/> Autorizo compartir estos datos con el negocio y el repartidor asignado para entregar mi pedido.</label><p className="muted">El negocio confirma la dirección y el horario. Pago al recibir, sujeto a confirmación de caja.</p></>}</section>}<label>{menu.table ? 'Alias (opcional)' : home?'Nombre de quien recibe':'Nombre para recoger'}<input value={alias} maxLength={100} disabled={!!pending} onChange={e => setAlias(e.target.value)}/></label>{home&&!menu.table&&<p>Envío: {formatMoney(fee,currency)}</p>}<p className="money">{formatMoney(total+(home&&!menu.table?fee:0), currency)}</p><p className="muted">El precio final se valida al enviar.</p><button className="primary" disabled={busy || (!cart.length && !pending)} onClick={() => void send()}>{busy ? 'Enviando…' : pending ? 'Reintentar pedido' : 'Enviar orden'}</button></div></Modal>}{status && <Modal title={`Pedido #${status.folio}`} close={() => setStatus(null)}><div className="stack"><div className="success">Tu pedido fue recibido.</div><select aria-label="Mis pedidos" value={status.token} onChange={e => setStatus(confirmations.find(c => c.token === e.target.value) || status)}>{confirmations.map(c => <option key={c.token} value={c.token}>Pedido #{c.folio}</option>)}</select><OrderStatus key={status.token} slug={slug} token={status.token}/></div></Modal>}</main>;
}
function OrderStatus({ slug, token }: {
    slug: string;
    token: string;
}) { const { data, error } = usePoll<{
    state: State;
    account?:{delivery:{state:DeliveryState;fee:number;scheduledAt:string|null}|null};
    deliveryCode?:string|null;
    items: {
        name: string;
        quantity: number;
        note: string;
    }[];
}>(`public/${slug}/status/${token}`); return <><Alert message={error}/>{data ? <><StateBadge state={data.state}/>{data.account?.delivery&&<p className="badge">Entrega: {deliveryLabels[data.account.delivery.state]}</p>}{data.account?.delivery?.scheduledAt&&<p>Entrega solicitada: {new Date(data.account.delivery.scheduledAt).toLocaleString('es-MX')}</p>}{data.deliveryCode&&<div className="notice">Código de entrega: <b>{data.deliveryCode}</b><p>Compártelo únicamente al recibir el pedido.</p></div>}{data.items.map((i, j) => <p key={j}>{i.quantity} × {i.name} {i.note && `· ${i.note}`}</p>)}</> : <p>Consultando estado…</p>}</>; }

