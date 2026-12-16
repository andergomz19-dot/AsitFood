'use client';
import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { Alert } from '@/components/ui';
export default function Login() { const [error, setError] = useState(''), [busy, setBusy] = useState(false); return <main className="brand-entry"><section className="brand-intro"><img className="brand-logo" src="/brand/asit-food-logo.webp" alt="ASIT FOOD · Powered by ASIT TECH" width={360} height={137}/><div className="brand-caption">Tu restaurante. Tu identidad.</div><h1>Tu operación, en tus manos.</h1><p>Controla pedidos, cocina y caja desde cualquier dispositivo.</p><div className="brand-features"><span>Admin</span><span>Cocina</span><span>Caja</span></div></section><section className="card stack brand-access"><div className="eyebrow">Acceso seguro</div><h2 className="mb-2">Acceso al negocio</h2><form className="stack" onSubmit={async (e) => { e.preventDefault(); setError(''); setBusy(true); const f = new FormData(e.currentTarget); try {
    const res = await signIn('credentials', { slug: f.get('slug'), email: f.get('email'), password: f.get('password'), redirect: false, callbackUrl: '/panel' });
    if (!res?.ok)
        setError('Datos incorrectos o acceso desactivado');
    else
        window.location.assign('/panel');
}
catch {
    setError('No hay conexión');
}
finally {
    setBusy(false);
} }}><label>Identificador del negocio<input name="slug" placeholder="cafe-luna" required autoComplete="organization"/></label><label>Correo electrónico<input name="email" type="email" required autoComplete="username"/></label><label>Contraseña<input name="password" type="password" required autoComplete="current-password"/></label><Alert message={error}/><button className="primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button></form><p className="muted text-sm">Cada restaurante tiene un espacio independiente.</p></section></main>; }
