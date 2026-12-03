import { NextRequest, NextResponse } from 'next/server';
import { API_URL } from '../../../lib/admin-session';

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q') ?? '';
  const page = request.nextUrl.searchParams.get('page') ?? '1';
  if (query.length > 100 || !/^[1-9]\d{0,5}$/.test(page)) return NextResponse.json({ message: 'Búsqueda o página inválida' }, { status: 400 });
  try {
    const params = new URLSearchParams({ q: query, page });
    const response = await fetch(`${API_URL}/api/lubricentros?${params}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    return NextResponse.json(await response.json(), { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ message: 'No se pudieron consultar los lubricentros. Intentá nuevamente.' }, { status: 503 }); }
}
