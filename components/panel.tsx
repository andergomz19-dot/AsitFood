'use client';
import { useState, type CSSProperties } from 'react';
import { signOut } from 'next-auth/react';
import { Inventory } from './inventory';
import { Kitchen } from './kitchen';
import { Cash } from './cash';
import { Admin } from './admin';
import { Reports } from './reports';
import { Addons } from './addons';
import {DeliveryBoard} from './delivery';
import {Printing} from './printing';
import { accentInk, type Me } from './client';
const icon:Record<string,string>={inventory:'▦',admin:'⚙',cash:'▤',kitchen:'♨',delivery:'➜',printing:'▧',reports:'▥',addons:'✦'};
const names={ADMIN:'Admin',KITCHEN:'Cocina',CASHIER:'Caja',DRIVER:'Repartidor'};
export function Panel({me}:{me:Me}){
 const [tab,setTab]=useState(me.role==='KITCHEN'?'kitchen':me.role==='CASHIER'?'cash':me.role==='DRIVER'?'delivery':'admin');
 const [business,setBusiness]=useState(me.tenant),[more,setMore]=useState(false);
 const tabs=me.role==='ADMIN'?[['admin','Mi negocio'],['cash','Caja'],['kitchen','Cocina'],['inventory','Inventario'],['delivery','Reparto'],['printing','Impresoras'],['reports','Reportes'],['addons','Funciones adicionales']]:me.role==='KITCHEN'?[['kitchen','Cocina'],['inventory','Inventario'],['printing','Impresoras']]:me.role==='DRIVER'?[['delivery','Mis entregas']]:[['cash','Caja'],['delivery','Reparto'],['printing','Impresoras']];
 const primary=tabs.slice(0,4),extra=tabs.slice(4);
 function navigate(id:string){if(!tabs.some(t=>t[0]===id))return;setTab(id);setMore(false);window.scrollTo({top:0,behavior:'auto'})}
 const tabButton=([id,label]:string[])=> <button key={id} className={tab===id?'active':'secondary'} aria-current={tab===id?'page':undefined} onClick={()=>navigate(id)}><span aria-hidden="true" className="staff-icon">{icon[id]}</span><span>{label}</span></button>;
 return <div className="staff-app" data-module={tab} style={{'--accent':business.color,'--accent-ink':accentInk(business.color)} as CSSProperties}>
 <header className="nav staff-header no-print"><div className="staff-identity">{business.logo&&<img className="w-10 h-10 object-contain" src={business.logo} alt=""/>}<div><div className="brand-wordmark"><img src="/brand/asit-food-icon.webp" width={24} height={24} alt=""/><span>ASIT <b>FOOD</b></span></div><strong>{business.name}</strong></div></div>
 <nav className="staff-nav" aria-label="Módulos"><div className="staff-primary">{primary.map(tabButton)}{extra.length>0&&<button className="secondary staff-more-toggle" aria-expanded={more} aria-controls="staff-extra" onClick={()=>setMore(v=>!v)}><span className="staff-icon" aria-hidden="true">⋯</span>Más</button>}</div>{extra.length>0&&<div id="staff-extra" className={'staff-extra'+(more?' is-open':'')}>{extra.map(tabButton)}</div>}</nav>
 <div className="staff-user"><small>{me.name} · {names[me.role]}</small><button className="secondary" onClick={()=>{if(window.confirm('¿Cerrar sesión?'))void signOut({callbackUrl:'/login'})}}>Salir</button></div></header>
 <main className="shell staff-shell" id="staff-content">{tab==='inventory'&&(me.role==='ADMIN'||me.role==='KITCHEN')&&<Inventory admin={me.role==='ADMIN'} branch={business.name}/>}{tab==='kitchen'&&<Kitchen admin={me.role==='ADMIN'}/>}{tab==='cash'&&<Cash business={business}/>}{tab==='admin'&&me.role==='ADMIN'&&<Admin onBusiness={setBusiness} onModule={navigate}/>}{tab==='reports'&&me.role==='ADMIN'&&<Reports/>}{tab==='delivery'&&me.role!=='KITCHEN'&&<DeliveryBoard role={me.role}/>}{tab==='printing'&&me.role!=='DRIVER'&&<Printing role={me.role} business={business}/>}{tab==='addons'&&me.role==='ADMIN'&&<Addons/>}</main></div>
}

