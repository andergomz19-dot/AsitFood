'use client';
import { useState, type CSSProperties } from 'react';
import { signOut } from 'next-auth/react';
import { Kitchen } from './kitchen';
import { Cash } from './cash';
import { Admin } from './admin';
import { Reports } from './reports';
import { Addons } from './addons';
import {DeliveryBoard} from './delivery';
import {Printing} from './printing';
import { accentInk, type Me } from './client';
export function Panel({ me }: {
    me: Me;
}) { const [tab, setTab] = useState(me.role === 'KITCHEN' ? 'kitchen' : me.role === 'CASHIER' ? 'cash' : me.role==='DRIVER'?'delivery':'admin'); const [business, setBusiness] = useState(me.tenant); const tabs = me.role === 'ADMIN' ? [['admin', 'Mi negocio'], ['kitchen', 'Cocina'], ['cash', 'Caja'], ['delivery','Reparto'], ['printing','Impresoras'], ['reports', 'Reportes'], ['addons','Funciones adicionales']] : me.role === 'KITCHEN' ? [['kitchen', 'Cocina'],['printing','Impresoras']] : me.role==='DRIVER'?[['delivery','Mis entregas']]:[['cash', 'Caja'],['delivery','Reparto'],['printing','Impresoras']]; return <div style={{ '--accent': business.color, '--accent-ink': accentInk(business.color) } as CSSProperties}><header className="nav no-print"><div className="row">{business.logo && <img className="w-10 h-10 object-contain" src={business.logo} alt=""/>}<div><div className="brand-wordmark"><img src="/brand/asit-food-icon.webp" width={24} height={24} alt="" /> <span>ASIT <b>FOOD</b></span></div><strong>{business.name}</strong></div></div><nav className="tabs" aria-label="Módulos">{tabs.map(([id, label]) => <button key={id} className={tab === id ? 'active' : 'secondary'} onClick={() => setTab(id)}>{label}</button>)}</nav><div className="row"><small>{me.name} · {{ ADMIN: 'Admin', KITCHEN: 'Cocina', CASHIER: 'Caja',DRIVER:'Repartidor' }[me.role]}</small><button className="secondary" onClick={() => void signOut({ callbackUrl: '/login' })}>Salir</button></div></header><main className="shell">{tab === 'kitchen' && <Kitchen admin={me.role === 'ADMIN'}/>}{tab === 'cash' && <Cash business={business}/>}{tab === 'admin' && me.role === 'ADMIN' && <Admin onBusiness={setBusiness} onModule={setTab}/>}{tab === 'reports' && me.role === 'ADMIN' && <Reports />}{tab==='delivery'&&me.role!=='KITCHEN'&&<DeliveryBoard role={me.role}/>}{tab==='printing'&&me.role!=='DRIVER'&&<Printing role={me.role} business={business}/>}{tab==='addons'&&me.role==='ADMIN'&&<Addons/>}</main></div>; }
