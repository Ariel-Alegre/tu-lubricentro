import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Dashboard from '../dashboard';
import { getAdmin } from '../lib/admin-session';

export const metadata: Metadata = { title: 'Panel raíz | Tu Lubricentro', robots: { index: false, follow: false } };

async function ProtectedDashboard() {
  if (!await getAdmin()) redirect('/login');
  return <Dashboard />;
}

export default function AdminPage() {
  return <Suspense fallback={<div className="dashboard-loading">Cargando panel...</div>}><ProtectedDashboard /></Suspense>;
}
