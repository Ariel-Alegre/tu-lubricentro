'use client';
import { apiFetch as fetch, apiUrl } from '../lib/static-api';
import { ContentSkeleton } from './loading-view';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from './static-link';
import { Alert, Button, Empty, Input, Pagination } from 'antd';
import { EnvironmentOutlined, SearchOutlined, ShopOutlined } from '@ant-design/icons';
import './business-directory.css';

type Business = { nombre: string; slug: string; ciudad: string; provincia: string; hasCover?: boolean; hasProfile: boolean };
type Directory = { rows: Business[]; total: number; page: number; pageSize: number };

function BusinessPhotos({ business }: { business: Business }) {
  const [profileFailed, setProfileFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const image = (kind: string) => apiUrl(`/api/public/lubricentros/${business.slug}/images/${kind}`);
  return <div className="directory-media">
    <div className="directory-cover">{business.hasCover && !coverFailed ? <Image src={image('cover')} alt={`Portada de ${business.nombre}`} fill sizes="(max-width: 480px) 100vw, (max-width: 1000px) 50vw, 400px" unoptimized onError={() => setCoverFailed(true)} /> : <span className="directory-cover-placeholder" aria-hidden="true"><ShopOutlined /></span>}</div>
    <span className="directory-avatar">{business.hasProfile && !profileFailed ? <Image src={image('profile')} alt={`Foto de perfil de ${business.nombre}`} width={80} height={80} unoptimized onError={() => setProfileFailed(true)} /> : <ShopOutlined />}</span>
  </div>;
}

export default function BusinessDirectory() {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true); setError('');
      try {
        const params = new URLSearchParams({ q: query.trim(), page: String(page) });
        const response = await fetch(`/api/public/lubricentros?${params}`, { cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw Error(data.message || 'No se pudieron consultar los lubricentros');
        if (!controller.signal.aborted) setDirectory(data);
      } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudieron consultar los lubricentros'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, query ? 300 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, page, reload]);

  return <section className="landing-section business-directory" id="lubricentros" aria-labelledby="directory-title">
    <div className="landing-container">
      <div className="directory-heading"><div><span className="landing-eyebrow">ENCONTRÁ TU LUBRICENTRO</span><h1 id="directory-title">Un buen servicio.<br />Más cerca tuyo.</h1><p>Conocé los comercios de Tu Lubricentro. Visitá su perfil para ver servicios, productos, horarios y cómo llegar.</p></div><label className="directory-search"><span>Buscá un lubricentro</span><Input prefix={<SearchOutlined />} allowClear maxLength={100} aria-label="Buscar lubricentros" placeholder="Nombre, ciudad o provincia" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); setLoading(true); }} /></label></div>
      {error ? <Alert type="warning" showIcon title="No pudimos cargar los lubricentros" description={error} action={<Button onClick={() => setReload((value) => value + 1)}>Reintentar</Button>} /> : <>
        <div className="directory-summary" role="status" aria-label={loading ? "Cargando lubricentros" : undefined}>{loading ? <span className="loading-shape loading-line loading-line-short" aria-hidden="true" /> : <span>{directory?.total ?? 0} {(directory?.total ?? 0) === 1 ? 'lubricentro encontrado' : 'lubricentros encontrados'}</span>}</div>
        <div className="directory-results" aria-busy={loading}>{!directory && loading ? <ContentSkeleton variant="cards" /> : directory?.rows.length ? <div className="directory-grid">{directory.rows.map((business) => <article className="directory-card" key={business.slug}><BusinessPhotos business={business} /><div className="directory-card-info"><h3>{business.nombre}</h3><p><EnvironmentOutlined /> {[business.ciudad, business.provincia].filter(Boolean).join(', ') || 'Ubicación en el perfil del comercio'}</p></div><Link href={`/${business.slug}`} className="landing-button landing-button-secondary" aria-label={`Ver perfil de ${business.nombre}`}>Ver lubricentro</Link></article>)}</div> : !loading && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={query ? 'No encontramos lubricentros con esa búsqueda.' : 'Todavía no hay lubricentros publicados.'}>{query && <Button onClick={() => { setQuery(''); setPage(1); }}>Ver todos</Button>}</Empty>}</div>
        {directory && directory.total > directory.pageSize && <Pagination className="directory-pagination" current={page} total={directory.total} pageSize={directory.pageSize} onChange={setPage} showSizeChanger={false} disabled={loading} responsive />}
      </>}
    </div>
  </section>;
}
