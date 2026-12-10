'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { staticBootScript } from '../lib/static-boot';

export default function StaticRouteShell({ initialPath, path, children }: { initialPath: string; path: string; children: ReactNode }) {
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const requested = window.location.pathname.replace(/\/$/, '') || '/';
    if (path !== requested) return;
    shell.current?.removeAttribute('data-route-pending');
    shell.current?.removeAttribute('data-boot-view');
  }, [path]);
  return <div className="static-app-shell" data-initial-path={initialPath} suppressHydrationWarning ref={shell}>
    <script dangerouslySetInnerHTML={{ __html: staticBootScript }} />
    <div className="static-app-boot" role="status" aria-label="Cargando página" aria-busy="true"><div className="static-boot-sidebar" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((index) => <span key={index} className="static-boot-shape" />)}</div><div className="static-boot-main" aria-hidden="true"><div className="static-boot-bar" /><div className="static-boot-content"><span className="static-boot-shape static-boot-heading" /><div className="static-boot-card"><span className="static-boot-shape" /></div><div className="static-boot-card">{[0, 1, 2, 3].map((index) => <span key={index} className="static-boot-shape" />)}</div></div></div></div>
    <div className="static-app-content">{children}</div>
  </div>;
}
