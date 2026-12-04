'use client';
import { useSyncExternalStore } from 'react';

const query = '(max-width: 1100px)';
function subscribe(callback: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}
// Match products.css; only mount the visible layout instead of hiding a full copy.
export function useProductLayout() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
