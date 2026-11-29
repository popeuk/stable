import type { Metadata } from "next";

/** Le titre de l'onglet : « Te choisir · Be Stable » (Analyse). */
export const metadata: Metadata = { title: "Te choisir" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
