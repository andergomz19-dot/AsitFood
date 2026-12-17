'use client';
import { useEffect, useRef } from 'react';
import { states, type State } from './client';
export function Alert({ message }: {
    message: string;
}) { return message ? <div role="alert" className="error">{message}</div> : null; }
export function StateBadge({ state }: {
    state: State;
}) { return <span className={`badge ${state}`}>{states[state]}</span>; }
export function Modal({ title, close, children }: {
    title: string;
    close: () => void;
    children: React.ReactNode;
}) { const ref = useRef<HTMLDialogElement>(null); useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []); return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); close(); }} className="dialog border-0 shadow-2xl backdrop:bg-black/60"><div className="row justify-between mb-4 dialog-heading"><h2>{title}</h2><button className="secondary no-print" onClick={close} aria-label="Cerrar ventana">Cerrar</button></div>{children}</dialog>; }
