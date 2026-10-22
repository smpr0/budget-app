import type { MetadataRoute } from "next";

// Makes the web app installable ("Add to Home Screen" on iPhone, "Install" in Chrome and Edge). There is no
// service worker yet, so the app still needs a connection: this gives it an icon and a full-screen window, not
// offline use.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Budget App",
    short_name: "Budget",
    description: "Personal finance and budgeting",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#2563eb",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
