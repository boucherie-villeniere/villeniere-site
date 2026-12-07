// Arrhes des temps forts (ex. Noël) : qui doit en verser et combien.

import { arrhesPayablesEnLigne, maintenantParis, plafonnerArrhes } from './commande';
import { getTempsForts, type TempsFort } from './data';
import { limiteArrhes } from './echeances';
import type { CommandeEnregistree } from './stockage';
import { stripeActif } from './stripe';

export const tempsFortDe = (c: Pick<CommandeEnregistree, 'evenement'>): TempsFort | undefined =>
  c.evenement ? getTempsForts().find((t) => t.nom === c.evenement) : undefined;

/**
 * Arrhes demandées pour une nouvelle commande. Jamais plus que la commande
 * elle-même quand son prix est ferme (aucun produit à peser).
 */
export function arrhesPour(t: TempsFort | undefined, lignes: { aLaPesee?: boolean; total: number }[]): number | null {
  const reglages = t?.carte?.commande;
  if (!reglages?.mentionArrhes?.trim() || !reglages.montantArrhes) return null;
  return plafonnerArrhes(reglages.montantArrhes, lignes);
}

/** Montant dû : celui figé à la commande, sinon celui du temps fort (commandes plus anciennes). */
export const montantArrhes = (c: CommandeEnregistree) => c.arrhes ?? tempsFortDe(c)?.carte?.commande?.montantArrhes ?? null;

export const demandeArrhes = (c: CommandeEnregistree) => c.arrhes != null || !!tempsFortDe(c)?.carte?.commande?.mentionArrhes?.trim();

/** Commande grisée dans le planning et absente des quantités à préparer. */
export const attendArrhes = (c: CommandeEnregistree) => demandeArrhes(c) && !c.arrhesRecues && c.statut === 'a-preparer';

export const jourParisDe = (iso: string) => maintenantParis(new Date(iso)).date;
export const limiteArrhesDe = (c: CommandeEnregistree) => limiteArrhes(jourParisDe(c.creeLe), c.date, tempsFortDe(c)?.carte?.commande?.dateLimite);

export const peutPayerEnLigne = (c: CommandeEnregistree) =>
  stripeActif() && !c.arrhesRecues && c.statut === 'a-preparer' && arrhesPayablesEnLigne(montantArrhes(c) ?? 0, c.lignes);
