// Sauvegarde envoyée chaque soir à la boutique (voir src/worker.ts) : toutes les
// commandes à venir, lisibles dans l'e-mail et dans un tableau joint (Excel).
// Si le site ou Internet tombe, la boutique garde sa liste.

import { attendArrhes, demandeArrhes } from './arrhes';
import { formaterDate, libelleTotal } from './commande';
import type { Reglages } from './data';
import { echapper, gabarit } from './emails';
import { chiffresTelephone } from './recherche';
import { aAppeler, STATUTS, type CommandeEnregistree } from './stockage';

/** Au-delà, certaines messageries coupent le message : la suite est dans le fichier. */
const DETAIL_MAX = 80;

const arrhes = (c: CommandeEnregistree) => (!demandeArrhes(c) ? '' : c.arrhesRecues ? 'reçues' : 'à recevoir');
const plats = (c: CommandeEnregistree) => c.lignes.map((l) => `${l.quantite} × ${l.nom}`);
const recueLe = (iso: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso));

/** Avec des points, Excel garde le zéro du début. */
const telephone = (t: string) => {
  const n = chiffresTelephone(t);
  return n.length === 10 ? n.match(/../g)!.join('.') : t;
};

/** Un texte saisi par un client ne doit jamais être pris pour une formule par Excel. */
const cellule = (v: string | number) => `"${String(v).replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`;

function tableau(commandes: CommandeEnregistree[]) {
  const entetes = ['Numéro', 'Retrait', 'Créneau', 'Nom', 'Téléphone', 'Commande', 'Convenu au téléphone', 'Commentaire', 'Total estimé', 'Arrhes', 'État', 'Occasion', 'E-mail', 'Reçue le'];
  const lignes = commandes.map((c) => [
    c.numero ?? '',
    c.date.split('-').reverse().join('/'),
    c.creneau,
    c.nom,
    telephone(c.telephone),
    plats(c).join('\n'),
    c.quantitesConfirmees ?? '',
    c.remarque ?? '',
    libelleTotal(c.lignes),
    arrhes(c),
    STATUTS[c.statut],
    c.evenement ?? '',
    c.email ?? '',
    recueLe(c.creeLe),
  ]);
  // Marque UTF-8 et points-virgules : Excel en français l'ouvre directement, accents compris.
  return `\ufeff${[entetes, ...lignes].map((l) => l.map(cellule).join(';')).join('\r\n')}\r\n`;
}

/** `commandes` : à venir, non annulées, déjà triées par date et créneau. */
export function sauvegarde({ date, commandes, r, origine }: { date: string; commandes: CommandeEnregistree[]; r: Reglages; origine: string }) {
  const n = `${commandes.length} commande${commandes.length > 1 ? 's' : ''} à venir`;
  let jour = '';
  const detail = commandes
    .slice(0, DETAIL_MAX)
    .map((c) => {
      const titre = c.date === jour ? '' : `<p style="margin:24px 0 8px;font:italic 20px/1.3 Georgia,serif;color:#15181B;border-bottom:1px solid #C2A063">${echapper(formaterDate(c.date))}</p>`;
      jour = c.date;
      const notes = [attendArrhes(c) && 'Arrhes à recevoir', aAppeler(c) && 'À appeler avant de couper', c.quantitesConfirmees && `Convenu : ${c.quantitesConfirmees}`, c.remarque && `« ${c.remarque} »`].filter((x) => typeof x === 'string' && x !== '') as string[];
      return `${titre}<p style="margin:0 0 12px"><strong>${echapper(c.creneau)} · ${echapper(c.nom)}</strong>${c.numero ? ` · n°&nbsp;${c.numero}` : ''} · ${echapper(c.telephone)}<br>${plats(c).map(echapper).join('<br>')}${notes.map((x) => `<br><em>${echapper(x)}</em>`).join('')}</p>`;
    })
    .join('');
  const reste = commandes.length - DETAIL_MAX;
  return {
    sujet: `Sauvegarde du ${formaterDate(date)} : ${n}`,
    html: gabarit({
      origine,
      r,
      titre: n[0].toUpperCase() + n.slice(1),
      apercu: 'La liste complète, à garder en cas de panne du site ou d’Internet.',
      contenu: `<p style="margin:0 0 14px">Voici toutes les commandes à partir de demain, en cas de panne du site ou d’Internet. Le fichier joint s’ouvre dans Excel et peut s’imprimer.</p>${detail}${reste > 0 ? `<p style="margin:24px 0"><strong>Et ${reste} autre${reste > 1 ? 's' : ''} dans le fichier joint.</strong></p>` : ''}`,
    }),
    fichier: { nom: `commandes-villeniere-${date}.csv`, texte: tableau(commandes) },
  };
}
