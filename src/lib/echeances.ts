// Quand écrire au client : relances d'arrhes et rappel avant le retrait.
// Règles pures, testées dans tests/regles.test.ts.
import { ajouterJours, enMinutes, maintenantParis } from './commande';

/** Minutes entre le rappel et le début du créneau. */
const AVANCE_RAPPEL = 60;

/**
 * Faut-il envoyer le rappel maintenant ? Dans l'heure qui précède le créneau,
 * sauf si la commande vient d'être passée (le client a déjà son récapitulatif).
 */
export function rappelDu(c: { date: string; creneau: string; creeLe: string }, now = new Date()) {
  const debut = enMinutes(c.creneau);
  const m = maintenantParis(now);
  if (debut === null || c.date !== m.date) return false;
  const envoi = debut - AVANCE_RAPPEL;
  if (m.minutes < envoi || m.minutes >= debut) return false;
  const cree = maintenantParis(new Date(c.creeLe));
  return cree.date < c.date || cree.minutes < envoi;
}

/** Dernier jour pour régler : la date limite du temps fort, et toujours avant le retrait. */
export function limiteArrhes(creeLe: string, retrait: string, limite?: string | null) {
  const veille = ajouterJours(retrait, -1);
  return limite && creeLe < limite && limite < veille ? limite : veille;
}

/**
 * Faut-il relancer aujourd'hui ? Deux jours après la commande, puis trois jours
 * et un jour avant la limite. Les jalons manqués ou rapprochés ne donnent
 * qu'une relance, et jamais deux le même jour.
 */
export function relanceDue({ creeLe, derniere, limite, aujourdhui }: { creeLe: string; derniere: string | null; limite: string; aujourdhui: string }) {
  if (aujourdhui > limite || aujourdhui <= creeLe) return false;
  const depuis = derniere ?? creeLe;
  const jalons = [ajouterJours(creeLe, 2), ajouterJours(limite, -3), ajouterJours(limite, -1)];
  // Commandé la veille de la limite : une seule relance, le dernier jour.
  if (!derniere) jalons.push(limite);
  return jalons.some((j) => j > depuis && j <= aujourdhui);
}
