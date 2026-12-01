"use client";

/**
 * La phrase du jour sur l'Accueil (reprise de l'app du Clos,
 * ~/Dreadsprint-v2/components/PhraseDuJour.tsx, 26 novembre 2026) : une seule
 * phrase, courte, en grand, qui change chaque jour. Tutoiement, clins d'œil
 * justes du monde du cheval, jamais de promesse. Styles : app/da.css (.da-mot).
 */
const PHRASES = [
  "Bonne journée à l’écurie.",
  "Bonne journée à toi et à tes chevaux.",
  "Une chose à la fois.",
  "Un café avant le foin ?",
  "Pense à souffler un peu aujourd’hui.",
  "Profite d’un moment avec tes chevaux.",
  "On espère que les chevaux ont passé une bonne nuit.",
  "Bon courage pour aujourd’hui.",
  "Merci de prendre soin d’eux.",
  "Belle journée à tous, à deux et à quatre jambes.",
];

export function PhraseDuJour() {
  const d = new Date();
  const jour = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
  return <p className="da-mot">{PHRASES[jour % PHRASES.length]}</p>;
}
