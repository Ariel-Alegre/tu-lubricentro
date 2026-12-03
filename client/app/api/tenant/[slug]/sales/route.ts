import { NextRequest, NextResponse } from 'next/server';
import { API_URL } from '../../../../lib/admin-session';
import { tenantCookie } from '../../../../lib/tenant-session';

async function handle(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (slug.length > 63 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return NextResponse.json({ message: 'Dirección inválida' }, { status: 400 });
  if (request.method === 'POST' && request.headers.get('origin') !== request.nextUrl.origin) return NextResponse.json({ message: 'Origen inválido' }, { status: 403 });
  const token = request.cookies.get(tenantCookie(slug))?.value;
  if (!token) return NextResponse.json({ message: 'Iniciá sesión' }, { status: 401 });
  try {
    const response = await fetch(`${API_URL}/api/tenant/${slug}/sales?page=${encodeURIComponent(request.nextUrl.searchParams.get('page') || '1')}`, {
      method: request.method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: request.method === 'POST' ? JSON.stringify(await request.json()) : undefined,
      cache: 'no-store', signal: AbortSignal.timeout(20000),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) throw Error('Backend no disponible');
    return NextResponse.json(await response.json(), { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ message: 'No se pudo confirmar la operación. Reintentá sin cambiar los productos para evitar duplicados.' }, { status: 503 }); }
}
export const GET = handle;
export const POST = handle;
