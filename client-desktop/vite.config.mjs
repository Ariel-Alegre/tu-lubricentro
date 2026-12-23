import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  root,
  publicDir: path.join(root, 'runtime/public'),
  resolve: { alias: { 'next/image': path.join(root, 'renderer/image.tsx') }, dedupe: ['react', 'react-dom', 'antd', '@ant-design/icons'] },
  define: { 'process.env.NEXT_PUBLIC_API_URL': '""' },
  oxc: { jsx: { runtime: 'automatic' } },
  plugins: [{ name: 'shared-global-styles', enforce: 'pre', transform(code, id) { if (id.replaceAll('\\', '/').endsWith('/client/app/globals.css')) return code.replace(/@import\s+"tailwindcss"[^;]*;/g, ''); } }],
  build: { outDir: 'renderer-dist', emptyOutDir: true, sourcemap: false, rolldownOptions: { onwarn(warning, warn) { if (warning.code !== 'MODULE_LEVEL_DIRECTIVE') warn(warning); } } },
});
