import type { MetadataRoute } from "next";

import { BRAND } from "@/lib/brand";

// Makes the web app installable ("Add to Home Screen" on iPhone, "Install" in Chrome and Edge). There is no
// service worker yet, so the app still needs a connection: this gives it an icon and a full-screen window, not
// offline use.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.fullName,
    short_name: BRAND.name,
    description: BRAND.description,
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F8FAF8",
    theme_color: "#191E1C",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
