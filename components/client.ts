'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
export class ApiError extends Error {
    constructor(public status: number, message: string) { super(message); }
}
export function requestUUID() { if (typeof crypto.randomUUID === 'function')
    return crypto.randomUUID(); const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; }
export async function api<T>(path: string, body?: unknown): Promise<T> { const res = await fetch(`/api/${path}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const data = await res.json(); if (!res.ok)
    throw new ApiError(res.status, data.error || 'Error de conexión'); return data as T; }
export const errorText = (e: unknown) => e instanceof Error ? e.message : 'No fue posible completar la operación';
export function usePoll<T>(path: string, ms = 4000) { const [data, setData] = useState<T | null>(null), [error, setError] = useState(''); const busy = useRef(false); const refresh = useCallback(async () => { if (busy.current)
    return; busy.current = true; try {
    setData(await api<T>(path));
    setError('');
}
catch (e) {
    setError(errorText(e));
}
finally {
    busy.current = false;
} }, [path]); useEffect(() => { void refresh(); const i = setInterval(() => void refresh(), ms); return () => clearInterval(i); }, [refresh, ms]); return { data, error, refresh }; }
export type Business = {
    name: string;
    slug: string;
    color: string;
    currency: string;
    logo: string | null;
    menuAccent: string | null;
    menuWelcome: string;
    menuFeatured: boolean;
};
export type Product = {
    id: string;
    name: string;
    description: string;
    price: number;
    available: boolean;
    photos: string[];
    video: string | null;
    categoryId: string;
    recommendationIds: string[];
    aiPhotos?: string[];
};
export type Category = {
    id: string;
    name: string;
    position: number;
    active: boolean;
    products: Product[];
};
export type Table = {
    id: string;
    name: string;
    qrToken: string;
    active: boolean;
};
export type Item = {
    id: string;
    name: string;
    unitPrice: number;
    quantity: number;
    note: string;
};
export type State = 'NEW' | 'PREPARING' | 'READY' | 'CANCELLED';
export const states: Record<State, string> = { NEW: 'Nueva', PREPARING: 'En preparación', READY: 'Lista', CANCELLED: 'Cancelada' };
export type Order = {
    id: string;
    folio: number;
    alias: string | null;
    state: State;
    createdAt: string;
    preparingAt?: string | null;
    readyAt?: string | null;
    items: Item[];
    account: {
        reference: string;
        mode: 'TABLE' | 'TAKEOUT';
        delivery?:{state:DeliveryState;scheduledAt?:string|null}|null;
    };
};
export type DeliveryState='WAITING'|'ASSIGNED'|'OUT'|'DELIVERED'|'FAILED'|'CANCELLED';
export const deliveryLabels:Record<DeliveryState,string>={WAITING:'Por asignar',ASSIGNED:'Asignado',OUT:'En camino',DELIVERED:'Entregado',FAILED:'Incidencia',CANCELLED:'Cancelado'};
export type Account = {
    delivery?:{state:DeliveryState;fee?:number;declaredMethod?:'CASH'|'CARD'|'TRANSFER'|null;cashCollected?:number|null}|null;
    id: string;
    tableId: string | null;
    reference: string;
    mode: 'TABLE' | 'TAKEOUT';
    currency: string;
    orders: Order[];
    createdAt: string;
};
export type Payment = {
    id: string;
    method: 'CASH' | 'CARD' | 'TRANSFER';
    total: number;
    received: number;
    change: number;
    currency: string;
    createdAt: string;
    voidedAt: string | null;
    loyaltyTicketCode?:string|null;
    loyaltyTicketPoints?:number;
    account: {
        reference: string;
        delivery?:{fee:number}|null;
        orders?: Order[];
    };
    user: {
        name: string;
    };
};
export type Shift = {
    id: string;
    opening: number;
    currency: string;
    openedAt: string;
    closedAt: string | null;
    expected: number | null;
    counted: number | null;
    difference: number | null;
    cashTotal: number | null;
    cardTotal: number | null;
    transferTotal: number | null;
    totals: {
        CASH: number;
        CARD: number;
        TRANSFER: number;
        expected: number;
    };
    user?: {
        name: string;
    };
};
export type Staff = {
    id: string;
    name: string;
    email: string;
    role: 'ADMIN' | 'KITCHEN' | 'CASHIER' | 'DRIVER';
    active: boolean;
};
export type Me = {
    id: string;
    name: string;
    role: Staff['role'];
    tenant: Business;
};
export function accentInk(hex: string) { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722 > .179 ? "#101d1b" : "#ffffff"; }

export function fireAccent(brand: string, custom?: string | null) { const color=custom || brand; const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)); return Math.max(...rgb)-Math.min(...rgb)<35 || Math.max(...rgb)<80 ? '#ff850e' : color; }
