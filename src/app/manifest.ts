import type { MetadataRoute } from "next";

// Lets field staff "Add to Home screen" and open the app full-screen like a native app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MSME Conversational AI",
    short_name: "MSME AI",
    description: "AI workspace for supporting micro and small enterprises",
    start_url: "/enterprises",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f7f5",
    theme_color: "#2f5d8a",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
