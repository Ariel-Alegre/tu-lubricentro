import Image from 'next/image';
import './loading-view.css';

function Line({ short = false }: { short?: boolean }) {
  return <span className={`loading-shape loading-line${short ? ' loading-line-short' : ''}`} />;
}

function LoadingBrand() {
  return <div className="loading-brand"><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div>;
}

export function ContentSkeleton({ variant = 'table' }: { variant?: 'table' | 'cards' | 'history' | 'form' }) {
  return <div className={`content-skeleton content-skeleton-${variant}`} role="status" aria-label="Cargando contenido" aria-busy="true"><div aria-hidden="true">
    {variant === 'table' ? <><div className="loading-table-head"><Line short /><Line short /><Line short /></div>{[0, 1, 2, 3, 4].map((row) => <div className="loading-table-row" key={row}><span className="loading-shape loading-square" /><div><Line short /><Line /></div><Line short /><span className="loading-shape loading-pill" /></div>)}</> : variant === 'cards' ? <div className="loading-cards">{[0, 1, 2].map((card) => <div className="loading-card" key={card}><div className="loading-shape loading-card-cover" /><div className="loading-card-body"><span className="loading-shape loading-avatar" /><Line short /><Line /><span className="loading-shape loading-button" /></div></div>)}</div> : variant === 'history' ? <>{[0, 1, 2].map((visit) => <div className="loading-history-card" key={visit}><span className="loading-shape loading-square" /><div><Line short /><Line /><Line /></div></div>)}</> : <div className="loading-form">{[0, 1].map((field) => <div key={field}><Line short /><span className="loading-shape loading-field" /></div>)}<span className="loading-shape loading-button" /></div>}
  </div></div>;
}

export default function LoadingView({ variant = 'site' }: { variant?: 'site' | 'profile' | 'panel' | 'login' | 'access' | 'history' }) {
  if (variant === 'panel') return <div className="page-loading loading-panel" role="status" aria-label="Cargando panel" aria-busy="true"><div className="loading-panel-sidebar" aria-hidden="true"><LoadingBrand /><div className="loading-panel-menu">{[0, 1, 2, 3, 4, 5].map((item) => <Line key={item} />)}</div></div><div className="loading-panel-main"><div className="loading-panel-navbar" /><div className="loading-panel-content"><div className="loading-heading" aria-hidden="true"><Line short /><Line /></div><div className="loading-panel-search" aria-hidden="true"><span className="loading-shape loading-field" /></div><ContentSkeleton /></div></div></div>;
  if (variant === 'login' || variant === 'access') return <div className={`page-loading loading-access${variant === 'login' ? ' loading-access-split' : ''}`} role="status" aria-label="Cargando acceso" aria-busy="true">{variant === 'login' && <div className="loading-access-story" aria-hidden="true"><LoadingBrand /><div><Line /><Line short /><Line /></div></div>}<div className="loading-access-main"><div className="loading-access-card"><LoadingBrand /><div className="loading-heading" aria-hidden="true"><Line short /><Line /></div><ContentSkeleton variant="form" /></div></div></div>;
  return <div className={`page-loading loading-${variant}`} role="status" aria-label={variant === 'profile' ? 'Cargando perfil del lubricentro' : variant === 'history' ? 'Cargando historial' : 'Cargando página'} aria-busy="true">
    <div className="loading-topbar" aria-hidden="true"><LoadingBrand /><span className="loading-shape loading-button" /></div>
    {variant === 'profile' ? <><div className="loading-profile-head" aria-hidden="true"><div className="loading-shape loading-cover" /><div className="loading-profile-identity"><span className="loading-shape loading-avatar" /><div><Line short /><Line /></div></div><div className="loading-profile-tabs"><Line short /><Line short /><Line short /></div></div><div className="loading-profile-body"><div className="loading-profile-sidebar" aria-hidden="true"><Line short /><Line /><Line /><Line short /></div><ContentSkeleton variant="cards" /></div></> : variant === 'history' ? <div className="loading-history-body"><div className="loading-heading" aria-hidden="true"><Line short /><Line /></div><ContentSkeleton variant="history" /></div> : <div className="loading-site-body" aria-hidden="true"><div className="loading-site-copy"><Line short /><div className="loading-shape loading-title" /><div className="loading-shape loading-title loading-title-short" /><Line /><Line /><span className="loading-shape loading-button" /></div><div className="loading-site-preview"><div className="loading-shape loading-cover" /><Line /><Line short /></div></div>}
  </div>;
}
