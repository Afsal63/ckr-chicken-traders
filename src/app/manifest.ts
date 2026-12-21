import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    scope: "/",
    name: "CKR Chicken Traders – Business & Accounting",
    short_name: "CKR Traders",
    description:
      "Simple daily purchases, sales, transportation expenses, FIFO stock, and profit & loss accounting for CKR Chicken Traders.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#fffbf5",
    theme_color: "#b45309",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
