import LoadingView from './components/loading-view';
import { AntdRegistry } from "@ant-design/nextjs-registry";
import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";

const geist = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Tu Lubricentro",
  description: "Clientes, servicios, productos y ventas para tu lubricentro, en un solo lugar.",
  icons: {
    icon: { url: '/tu-lubricentro-logo.png?v=1', type: 'image/png' },
    shortcut: '/tu-lubricentro-logo.png?v=1',
    apple: '/tu-lubricentro-logo.png?v=1',
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={geist.variable}>
      <body>
        <Suspense fallback={<LoadingView variant="site" />}>
          <AntdRegistry>{children}</AntdRegistry>
        </Suspense>
      </body>
    </html>
  );
}
