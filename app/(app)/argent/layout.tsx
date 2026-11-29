import type { Metadata } from "next";

/** Le titre de l'onglet (et le nom proposé à l'enregistrement en PDF) : « Suivi · Be Stable ». */
export const metadata: Metadata = { title: "Suivi" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
