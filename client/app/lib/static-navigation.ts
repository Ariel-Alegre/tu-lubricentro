'use client';
import { useMemo, useSyncExternalStore } from 'react';

const eventName = 'tulubricentro:navigation';
function subscribe(callback: () => void) {
  window.addEventListener('popstate', callback);
  window.addEventListener(eventName, callback);
  return () => { window.removeEventListener('popstate', callback); window.removeEventListener(eventName, callback); };
}
function navigate(href: string, replace = false, options?: { scroll?: boolean }) {
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) { window.location.assign(url.href); return; }
  window.history[replace ? 'replaceState' : 'pushState'](window.history.state, '', url.pathname + url.search + url.hash);
  window.dispatchEvent(new Event(eventName));
  if (options?.scroll !== false) {
    if (url.hash) requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView()));
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }
}
const router = {
  push: (href: string, options?: { scroll?: boolean }) => navigate(href, false, options),
  replace: (href: string, options?: { scroll?: boolean }) => navigate(href, true, options),
  back: () => window.history.back(), forward: () => window.history.forward(),
  refresh: () => window.dispatchEvent(new Event('tulubricentro:refresh')),
  prefetch: () => Promise.resolve(),
};
export function useRouter() { return router; }
export function usePathname(initialPath = '') { return useSyncExternalStore(subscribe, () => window.location.pathname.replace(/\/$/, '') || '/', () => initialPath); }
export function useSearchParams() {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => '');
  return useMemo(() => new URLSearchParams(search), [search]);
}
export function installStaticNavigation() {
  const click = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element)?.closest?.('a');
    if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
    const url = new URL(anchor.href, window.location.href);
    if (!/^https?:$/.test(url.protocol) || url.origin !== window.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/')) return;
    if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return;
    event.preventDefault(); navigate(url.pathname + url.search + url.hash);
  };
  document.addEventListener('click', click);
  return () => document.removeEventListener('click', click);
}
