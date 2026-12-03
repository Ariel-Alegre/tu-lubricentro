import LoadingView from '../../components/loading-view';
import { Suspense } from 'react';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Acceso de administrador raíz | Tu Lubricentro', robots: { index: false, follow: false } };

import { redirect } from 'next/navigation';
import { getAdmin } from '../../lib/admin-session';
import LoginForm from './login-form';

async function Login() {
  if (await getAdmin()) redirect('/admin');
  return <LoginForm />;
}

export default function LoginPage() {
  return <Suspense fallback={<LoadingView variant="access" />}><Login /></Suspense>;
}
