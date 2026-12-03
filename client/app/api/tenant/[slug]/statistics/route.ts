import { NextRequest, NextResponse } from 'next/server';
import { API_URL } from '../../../../lib/admin-session';
import { tenantCookie } from '../../../../lib/tenant-session';

export async function GET(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (slug.length > 63 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return NextResponse.json({ message: 'Dirección inválida' }, { status: 400 });
  const token = request.cookies.get(tenantCookie(slug))?.value;
  if (!token) return NextResponse.json({ message: 'Iniciá sesión' }, { status: 401 });
  try {
    const params = new URLSearchParams({ from: request.nextUrl.searchParams.get('from') || '', to: request.nextUrl.searchParams.get('to') || '' });
    const response = await fetch(`${API_URL}/api/tenant/${slug}/statistics?${params}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.headers.get('content-type')?.includes('application/json')) throw Error('Backend no disponible');
    return NextResponse.json(await response.json(), { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ message: 'No se pudo conectar con el servidor para consultar las estadísticas' }, { status: 503 }); }
}
