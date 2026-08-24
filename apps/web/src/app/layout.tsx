import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "¡Mío! — Live commerce",
  description: "Reserva verificable en vivo con pago USD₮",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
