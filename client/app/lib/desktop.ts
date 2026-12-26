'use client';
import { useSyncExternalStore } from 'react';
import type { Tenant } from './tenant-session';
export type DesktopStatus = { historyEnabled: boolean; online: boolean; pending: boolean; lastSync: string | null; message: string };
export type DesktopSession = { account: Tenant; token: string };
declare global {
  interface Window {
    TU_LUBRICENTRO_DESKTOP?: {
      bootstrap: () => Promise<DesktopSession | null>;
      activate: (email: string, password: string) => Promise<DesktopSession>;
      status: () => Promise<DesktopStatus>;
      sync: () => Promise<DesktopStatus>;
      openWhatsApp: (url: string) => Promise<void>;
      backup: () => Promise<boolean>;
      restore: () => Promise<boolean>;
    };
  }
}
const event = 'tulubricentro:desktop-status';
let snapshot: DesktopStatus | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();
function read() {
  void window.TU_LUBRICENTRO_DESKTOP?.status().then((value) => {
    if (JSON.stringify(value) === JSON.stringify(snapshot)) return;
    snapshot = value;
    for (const notify of listeners) notify();
  }).catch(() => {});
}
function subscribe(notify: () => void) {
  if (!window.TU_LUBRICENTRO_DESKTOP) return () => {};
  listeners.add(notify);
  if (listeners.size === 1) { read(); timer = setInterval(read, 15000); window.addEventListener(event, read); }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) { clearInterval(timer); timer = undefined; window.removeEventListener(event, read); }
  };
}
export function useDesktopStatus() {
  return useSyncExternalStore(subscribe, () => snapshot, () => null);
}
export function refreshDesktopStatus() { window.dispatchEvent(new Event(event)); }
