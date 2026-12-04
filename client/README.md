This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

Este cliente se publica como un sitio estático. `npm run build` compila
`static-app` y copia la exportación final a `client/out`.

En Vercel, configurá **Root Directory: `client`**. `client/vercel.json` define
**Framework Preset: Other**, **Build Command: `npm run build`** y
**Output Directory: `out`**. No uses el preset Next.js: buscaría el manifiesto
en `client/.next`, que no es la salida de este proyecto.

La regla de rutas permite abrir directamente perfiles y paneles de cada
lubricentro. Conserva los archivos estáticos existentes y no intercepta la API.
El servidor y los sockets siguen conectándose a Railway mediante
`NEXT_PUBLIC_API_URL`. Después de subir la configuración, hacé un nuevo despliegue.

