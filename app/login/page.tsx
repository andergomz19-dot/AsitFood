'use client';
import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { Alert } from '@/components/ui';
export default function Login() { const [error, setError] = useState(''), [busy, setBusy] = useState(false); return <main className="shell" style={{ maxWidth: 480, paddingTop: 60 }}><div className="eyebrow mb-3">ASIT / GASTRO</div><h1 className="mb-5">Acceso al negocio</h1><form className="card stack" onSubmit={async (e) => { e.preventDefault(); setError(''); setBusy(true); const f = new FormData(e.currentTarget); try {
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
} }}><label>Identificador del negocio<input name="slug" placeholder="cafe-luna" required autoComplete="organization"/></label><label>Correo electrónico<input name="email" type="email" required autoComplete="username"/></label><label>Contraseña<input name="password" type="password" required autoComplete="current-password"/></label><Alert message={error}/><button className="primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button></form></main>; }
