import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import { AmbientBackground } from "@/components/layout/ambient-background";
import { Providers } from "@/components/layout/providers";
import "./globals.css";

const barlow = Barlow({ variable: "--font-barlow", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
// Condensada solo para títulos (2 tipografías en total).
const barlowCondensed = Barlow_Condensed({ variable: "--font-barlow-condensed", subsets: ["latin"], weight: ["600", "700"] });

export const metadata: Metadata = {
  title: { default: "Tareas", template: "%s · Tareas" },
  description: "Gestión de tareas con verificación fotográfica",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a1220",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-AR">
      <body className={`${barlow.variable} ${barlowCondensed.variable} min-h-dvh bg-canvas text-ink antialiased`}>
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-field focus:bg-surface focus:px-4 focus:py-2"
        >
          Saltar al contenido
        </a>
        <AmbientBackground />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
