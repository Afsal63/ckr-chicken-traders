import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getSessionUser } from "@/lib/auth";
import { AppProvider } from "@/components/AppContext";

export const metadata: Metadata = {
  title: "CKR Chicken Traders – Business & Accounting",
  description:
    "Simple daily purchases, sales, transportation expenses, FIFO stock, and profit & loss accounting for CKR Chicken Traders.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CKR Traders",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#b45309",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getSessionUser();

  return (
    <html
      lang={user?.preferredLang === "ml" ? "ml" : "en"}
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <AppProvider initialUser={user}>{children}</AppProvider>
      </body>
    </html>
  );
}
