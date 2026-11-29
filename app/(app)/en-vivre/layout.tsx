import type { Metadata } from "next";

/** Le titre de l'onglet : « En vivre · Be Stable » (Analyse). */
export const metadata: Metadata = { title: "En vivre" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
