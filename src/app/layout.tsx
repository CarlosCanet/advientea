import type { Metadata } from "next";

import { Figtree, Griffy } from "next/font/google";

import "./globals.css";
import Navbar from "@/components/Navbar";
import SentryUser from "@/components/SentryUser";
import { Toaster } from "@/components/ui/sonner";
import { verifySession } from "@/lib/dal";

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
});

const griffy = Griffy({
  subsets: ["latin"],
  variable: "--font-griffy",
  weight: "400",
});

export const metadata: Metadata = {
  description: "Advientea page",
  icons: {
    icon: "/favicon.png",
  },
  title: "Advienté",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { user } = await verifySession();
  return (
    <html className={`${figtree.variable} ${griffy.variable}`} lang="es">
      <body className="min-h-screen bg-background antialiased">
        {/* Sized to the screen, not the page: on the body, `cover` rescaled the leaves whenever the page grew, as a textarea does while typing. */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-lvh leaf-background" />
        <Navbar />
        <main className="pt-(--navbar-height)">{children}</main>
        <Toaster position="top-center" richColors />
        <SentryUser user={user ? { id: user.id, username: user.username } : null} />
      </body>
    </html>
  );
}
