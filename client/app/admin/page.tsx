import LoadingView from '../components/loading-view';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Dashboard from '../dashboard';
import { getAdmin } from '../lib/admin-session';

export const metadata: Metadata = { title: 'Panel raíz | Tu Lubricentro', robots: { index: false, follow: false } };

async function ProtectedDashboard() {
  if (!await getAdmin()) redirect('/');
  return <Dashboard />;
}

export default function AdminPage() {
  return <Suspense fallback={<LoadingView variant="panel" />}><ProtectedDashboard /></Suspense>;
}
