import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Minecraft Server Panel", description: "Управление Minecraft-сервером Exaroton" };
export const viewport: Viewport = { themeColor: "#111827", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
