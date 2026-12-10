import type { NextConfig } from 'next';
import path from 'node:path';

const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'https://tu-lubricentro-production.up.railway.app' },
  turbopack: {
    root: path.resolve(__dirname, '..'),
    rules: { '*.css': { loaders: [{ loader: '@tailwindcss/turbopack', options: { base: path.resolve(__dirname, '../app') } }], as: '*.css' } },
  },
};
export default function configuration(phase: string): NextConfig {
  if (phase !== 'phase-development-server') return config;
  return {
    ...config,
    output: undefined,
    async rewrites() { return { fallback: [
      { source: '/historial/:token([a-f0-9]{64})', destination: '/historial' },
      { source: '/:slug([a-z0-9]+(?:-[a-z0-9]+)*)/:plate((?!admin$|login$)[A-Za-z0-9]{5,10})', destination: '/historial' },
      { source: '/:path*', destination: '/' },
    ] }; },
  };
}
