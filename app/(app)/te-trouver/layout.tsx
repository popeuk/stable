import type { Metadata } from "next";

/** Le titre de l'onglet : « Te trouver · Be Stable » (Analyse). */
export const metadata: Metadata = { title: "Te trouver" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
