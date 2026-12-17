'use client';
import { useCallback, useEffect, useState } from 'react';
import { accentInk, fireAccent, api, errorText, type Business, type Category, type Product, type Staff, type Table } from './client';
import { Alert, Modal } from './ui';
import { cents, formatMoney } from '@/lib/money';
import {MenuImport} from './menu-import';
import {AIStudio} from './ai-studio';
import {Onboarding} from './onboarding';
type Data = {
    business: Business;
    categories: Category[];
    products: Product[];
    tables: Table[];
    users: Staff[];
};
const currencies = ['MXN', 'USD', 'EUR', 'CAD', 'BRL', 'COP', 'ARS', 'PEN', 'GBP'];
const roleNames = { ADMIN: 'Admin', KITCHEN: 'Cocina', CASHIER: 'Caja', DRIVER:'Repartidor' };
type Edit = {
    kind: 'category';
    value?: Category;
} | {
    kind: 'product';
    value?: Product;
} | {
    kind: 'table';
    value?: Table;
} | {
    kind: 'user';
    value?: Staff;
};
async function sendFile(file: File) { const body = new FormData(); body.append('file', file); const r = await fetch('/api/admin/upload', { method: 'POST', body }); const d = await r.json(); if (!r.ok)
    throw new Error(d.error || 'Error al cargar archivo'); return d.url as string; }
export function Admin({ onBusiness,onModule }: {
    onBusiness: (b: Business) => void;
    onModule: (module:string)=>void;
}) {
    const [productQuery,setProductQuery]=useState('');const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [message, setMessage] = useState(''), [section, setSection] = useState('identity'), [edit, setEdit] = useState<Edit | null>(null), [qr, setQr] = useState<Table | null>(null);
    const refresh = useCallback(async () => { try {
        const d = await api<Data>('admin/data');
        setData(d);
        onBusiness(d.business);
        setError('');
    }
    catch (e) {
        setError(errorText(e));
    } }, [onBusiness]);
    useEffect(() => { void refresh(); }, [refresh]);
    async function save(payload: unknown) { await api('admin/save', payload); await refresh(); setEdit(null); setMessage('Cambios guardados'); }
    return <div className="stack admin-mobile"><div><div className="eyebrow">Configuración autónoma</div><h1>Mi negocio</h1><p className="muted">Personaliza tu restaurante sin tocar código.</p></div><Alert message={error}/>{message && <div role="status" className="success">{message}</div>}<div className="tabs admin-section-tabs" aria-label="Secciones del negocio">{[['onboarding','Inicio guiado'], ['identity', 'Identidad'], ['categories', 'Categorías'], ['products', 'Productos'], ['import','Importar con IA'], ['studio','AI STUDIO'], ['tables', 'Mesas y QR'], ['users', 'Personal']].map(([k, l]) => <button key={k} className={section === k ? 'active' : 'secondary'} onClick={() => { setSection(k); setMessage(''); }}>{l}</button>)}</div><label className="admin-section-select">Sección del negocio<select value={section} onChange={e=>{setSection(e.target.value);setMessage('')}}>{[['onboarding','Inicio guiado'],['identity','Identidad'],['categories','Categorías'],['products','Productos'],['import','Importar con IA'],['studio','AI STUDIO'],['tables','Mesas y QR'],['users','Personal']].map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>{data && <>{section==='onboarding'&&<Onboarding navigate={target=>{if(['addons','kitchen','cash'].includes(target))onModule(target);else setSection(target)}}/>}{section==='studio'&&<AIStudio products={data.products} currency={data.business.currency} onDone={()=>void refresh()}/>}{section==='import'&&<MenuImport onDone={()=>void refresh()}/>}{section === 'identity' && <Identity business={data.business} save={save}/>}{section === 'categories' && <><button className="primary self-start" onClick={() => setEdit({ kind: 'category' })}>Nueva categoría</button><div className="gridcards">{data.categories.map(c => <article className="card stack" key={c.id}><h2>{c.name}</h2><p>{c.active ? 'Visible' : 'Oculta'} · Posición {c.position}</p><button className="secondary" onClick={() => setEdit({ kind: 'category', value: c })}>Editar categoría</button></article>)}</div></>}{section === 'products' && <><button className="primary" disabled={!data.categories.length} onClick={() => setEdit({ kind: 'product' })}>Nuevo producto</button>{!data.categories.length && <p>Primero crea una categoría.</p>}<label>Buscar producto<input type="search" value={productQuery} onChange={e=>setProductQuery(e.target.value)}/></label><div className="gridcards admin-products">{data.products.filter(p=>p.name.toLowerCase().includes(productQuery.trim().toLowerCase())).map(p => <article className="card stack" key={p.id}>{p.photos[0] && <img src={p.photos[0]} alt={p.name} className="product-photo"/>}<h2>{p.name}</h2><p>{formatMoney(p.price, data.business.currency)} · {p.available ? 'Disponible' : 'Agotado'}</p><button className="secondary" onClick={() => setEdit({ kind: 'product', value: p })}>Editar producto</button></article>)}</div></>}{section === 'tables' && <><button className="primary" onClick={() => setEdit({ kind: 'table' })}>Nueva mesa</button><a href={`/m/${data.business.slug}`} target="_blank" rel="noreferrer" className="btn secondary">Abrir menú para llevar</a><div className="gridcards">{data.tables.map(t => <article className="card stack" key={t.id}><h2>{t.name}</h2><p>{t.active ? 'Activa' : 'Inactiva'}</p><button className="secondary" onClick={() => setEdit({ kind: 'table', value: t })}>Editar mesa</button><button className="secondary" onClick={() => setQr(t)}>Ver QR</button><a className="btn secondary" href={`/api/admin/qr/${t.id}?download=1`}>Descargar QR</a><a className="btn secondary" href={`/m/${data.business.slug}?table=${t.qrToken}`} target="_blank" rel="noreferrer">Abrir menú de mesa</a></article>)}</div></>}{section === 'users' && <><button className="primary" onClick={() => setEdit({ kind: 'user' })}>Nuevo usuario</button><div className="gridcards">{data.users.map(u => <article className="card stack" key={u.id}><h2>{u.name}</h2><p className="break-all">{u.email}</p><p>{roleNames[u.role]} · {u.active ? 'Activo' : 'Inactivo'}</p><button className="secondary" onClick={() => setEdit({ kind: 'user', value: u })}>Editar usuario</button></article>)}</div></>}</>}{data && edit && <Editor key={`${edit.kind}:${edit.value?.id || 'new'}`} edit={edit} data={data} close={() => setEdit(null)} save={save}/>}{qr && <Modal title={`QR · ${qr.name}`} close={() => setQr(null)}><div className="stack items-center"><h2>{data?.business.name}</h2><img className="qr" src={`/api/admin/qr/${qr.id}`} alt={`Código QR de ${qr.name}`}/><p>Escanea para ver el menú y ordenar.</p><a className="btn secondary" href={`/api/admin/qr/${qr.id}?download=1`}>Descargar PNG</a><button className="primary" onClick={() => window.print()}>Imprimir QR</button></div></Modal>}</div>;
}
function Identity({ business, save }: {
    business: Business;
    save: (payload: unknown) => Promise<void>;
}) { const [name, setName] = useState(business.name), [color, setColor] = useState(business.color), [currency, setCurrency] = useState(business.currency), [logo, setLogo] = useState(business.logo), [menuAccent,setMenuAccent]=useState(business.menuAccent), [menuWelcome,setMenuWelcome]=useState(business.menuWelcome), [menuFeatured,setMenuFeatured]=useState(business.menuFeatured), [error, setError] = useState(''), [busy, setBusy] = useState(false); return <div className="two"><form className="card stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); try {
    await save({ type: 'business', name, color, currency, logo, menuAccent, menuWelcome, menuFeatured });
}
catch (e) {
    setError(errorText(e));
}
finally {
    setBusy(false);
} }}><h2>Identidad visual</h2><label>Nombre comercial<input value={name} maxLength={100} required onChange={e => setName(e.target.value)}/></label><label>Color principal<input type="color" value={color} onChange={e => setColor(e.target.value)}/></label><label>Moneda<select value={currency} onChange={e => setCurrency(e.target.value)}>{currencies.map(c => <option key={c}>{c}</option>)}</select></label><label>Logotipo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={async (e) => { const f = e.target.files?.[0]; if (!f)
    return; setBusy(true); setError(''); try {
    setLogo(await sendFile(f));
}
catch (e) {
    setError(errorText(e));
}
finally {
    setBusy(false);
} }}/></label>{logo && <button type="button" className="secondary" onClick={() => setLogo(null)}>Quitar logotipo</button>}<fieldset className="fire-settings stack"><legend>Estilo del menú · Fire</legend><p className="muted">Oscuro, gastronómico e impactante.</p><label><input type="checkbox" checked={menuAccent===null} onChange={e=>setMenuAccent(e.target.checked?null:fireAccent(color))}/> Color de acento automático</label>{menuAccent!==null && <label>Color de acento del menú<input type="color" value={menuAccent} onChange={e=>setMenuAccent(e.target.value)}/></label>}<p className="muted text-sm">Se aplica naranja de contraste si el color seleccionado es demasiado oscuro o neutro.</p><label>Mensaje de bienvenida<input value={menuWelcome} maxLength={140} onChange={e=>setMenuWelcome(e.target.value)}/></label><label><input type="checkbox" checked={menuFeatured} onChange={e=>setMenuFeatured(e.target.checked)}/> Mostrar selección de la casa</label></fieldset><Alert message={error}/><button className="primary" disabled={busy}>Guardar identidad</button></form><div className="card stack"><div className="eyebrow">Vista previa del menú</div><div className="fire-preview" style={{'--preview-accent':fireAccent(color,menuAccent),color:'#fff'} as React.CSSProperties}><div className="fire-preview-hero">{logo && <img src={logo} alt="Logo"/>}<h2>{name}</h2>{menuWelcome && <p>{menuWelcome}</p>}</div>{menuFeatured && <div className="fire-preview-feature"><small>Selección de la casa</small><strong>Especialidades recomendadas</strong></div>}<div className="fire-preview-product"><div className="fire-preview-placeholder" aria-hidden="true">🍽</div><h3>Ejemplo de platillo</h3><strong>{formatMoney(12500,currency)}</strong><span className="fire-preview-button" style={{color:accentInk(fireAccent(color,menuAccent))}}>Ver y agregar +</span></div></div></div></div>; }
function Editor({ edit, data, close, save }: {
    edit: Edit;
    data: Data;
    close: () => void;
    save: (payload: unknown) => Promise<void>;
}) { const v = edit.value; const product = edit.kind === 'product' ? edit.value : undefined; const [photos, setPhotos] = useState<string[]>(product?.photos || []), [video, setVideo] = useState<string | null>(product?.video || null), [recommendationIds,setRecommendationIds]=useState<string[]>(product?.recommendationIds || []), [busy, setBusy] = useState(false), [error, setError] = useState(''); async function submit(f: FormData) { const common = { id: v?.id, name: String(f.get('name')) }; switch (edit.kind) {
    case 'category': return save({ type: 'category', ...common, position: Number(f.get('position')), active: f.get('active') === 'on' });
    case 'table': return save({ type: 'table', ...common, active: f.get('active') === 'on' });
    case 'product': return save({ type: 'product', ...common, categoryId: f.get('categoryId'), description: f.get('description'), price: cents(String(f.get('price'))), available: f.get('active') === 'on', photos, video, recommendationIds });
    case 'user': return save({ type: 'user', ...common, email: f.get('email'), role: f.get('role'), active: f.get('active') === 'on', ...(f.get('password') ? { password: f.get('password') } : {}) });
} } return <Modal title={`${v ? 'Editar' : 'Crear'} ${{ category: 'categoría', product: 'producto', table: 'mesa', user: 'usuario' }[edit.kind]}`} close={close}><form className="stack" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setError(''); try {
    await submit(f);
}
catch (e) {
    setError(errorText(e));
}
finally {
    setBusy(false);
} }}><label>Nombre<input name="name" defaultValue={v?.name} required maxLength={100}/></label>{edit.kind === 'category' && <label>Posición<input type="number" min="0" max="999" name="position" defaultValue={edit.value?.position || 0} required/></label>}{edit.kind === 'product' && <><label>Categoría<select name="categoryId" defaultValue={product?.categoryId}>{data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Precio<input name="price" inputMode="decimal" required defaultValue={product ? (product.price / 100).toFixed(2) : ''}/></label><label>Descripción<textarea name="description" maxLength={2000} defaultValue={product?.description}/></label><label>Fotografías (hasta 8)<input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy || photos.length >= 8} onChange={async (e) => { const files = Array.from(e.target.files || []).slice(0, 8 - photos.length); setBusy(true); setError(''); try {
    const uploaded = [];
    for (const file of files)
        uploaded.push(await sendFile(file));
    setPhotos([...photos, ...uploaded]);
}
catch (e) {
    setError(errorText(e));
}
finally {
    setBusy(false);
} }}/></label><div className="row">{photos.map(p => <div key={p}><img src={p} alt="Foto del producto" className="w-24 h-24 object-cover rounded-lg"/><button type="button" className="secondary" onClick={() => setPhotos(photos.filter(x => x !== p))}>Quitar</button></div>)}</div><label>Video opcional MP4<input type="file" accept="video/mp4" disabled={busy} onChange={async (e) => { const f = e.target.files?.[0]; if (!f)
    return; setBusy(true); setError(''); try {
    setVideo(await sendFile(f));
}
catch (e) {
    setError(errorText(e));
}
finally {
    setBusy(false);
} }}/></label>{video && <><video controls preload="none" src={video}/><button type="button" className="secondary" onClick={() => setVideo(null)}>Quitar video</button></>}<fieldset className="fire-settings stack"><legend>Venta sugerida</legend><p className="muted">Selecciona hasta 8 complementos. Se mostrarán cuando el cliente agregue este producto al carrito. No se añaden automáticamente.</p><div className="upsell-admin-list">{data.products.filter(p=>p.id!==product?.id).map(p=><label key={p.id}><input type="checkbox" checked={recommendationIds.includes(p.id)} disabled={!recommendationIds.includes(p.id)&&recommendationIds.length>=8} onChange={e=>setRecommendationIds(prev=>e.target.checked?[...prev,p.id]:prev.filter(id=>id!==p.id))}/>{p.name} · {formatMoney(p.price,data.business.currency)}{!p.available?' (agotado)':''}</label>)}</div><small>{recommendationIds.length}/8 seleccionados</small></fieldset></>}{edit.kind === 'user' && <><label>Correo<input name="email" type="email" required defaultValue={edit.value?.email}/></label><label>Tipo de usuario<select name="role" defaultValue={edit.value?.role || 'CASHIER'}>{Object.entries(roleNames).map(([r, l]) => <option key={r} value={r}>{l}</option>)}</select></label><label>{v ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}<input name="password" type="password" minLength={10} maxLength={128} required={!v} autoComplete="new-password"/></label></>}<label><input name="active" type="checkbox" defaultChecked={edit.kind === 'product' ? (product?.available ?? true) : (edit.value?.active ?? true)}/>{edit.kind === 'product' ? 'Disponible' : 'Activo / visible'}</label><Alert message={error}/><button className="primary" disabled={busy}>Guardar</button></form></Modal>; }
