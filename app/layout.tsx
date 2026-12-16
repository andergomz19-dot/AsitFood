import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'ASIT GASTRO', description: 'Menú, cocina y caja en una plataforma', robots: { index: false, follow: false } };
export default function RootLayout({ children }: {
    children: React.ReactNode;
}) { return <html lang="es-MX"><body>{children}</body></html>; }
