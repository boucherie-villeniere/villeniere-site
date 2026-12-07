// E-mails envoyés au client après sa commande : récapitulatif, arrhes reçues,
// relance des arrhes, rappel une heure avant le retrait. Chaque envoi est noté
// sur la commande : la boutique voit dans le planning si un e-mail n'est pas parti.

import { env } from 'cloudflare:workers';
import { attendArrhes, limiteArrhesDe, montantArrhes, peutPayerEnLigne } from './arrhes';
import { formaterDate, formaterPrix } from './commande';
import { getClickCollect, getReglages, getTextesEmails } from './data';
import { blocCommentaire, bouton, echapper, encadreRetrait, envoyerEmail, gabarit, paragraphesHtml, tableauLignes } from './emails';
import { aAppeler, libererEnvoi, noterEmail, reserverEnvoi, type CommandeEnregistree } from './stockage';
import { remplir, type TexteEmail, type Valeurs } from './textes-emails';

export const lienPaiement = (origine: string, id: string) => `${origine}/paiement/${id}`;
const GRAS = 'font-weight:bold;color:#15181B';

/** Envoie à la boutique ; renvoie false sans bloquer en cas d'échec. */
export async function ecrireBoutique(m: { sujet: string; html: string; replyTo?: string }) {
  try {
    await envoyerEmail(env.RESEND_API_KEY, { ...m, to: getClickCollect().emailCommandes, expediteur: env.COMMANDES_EXPEDITEUR });
    return true;
  } catch (e) {
    console.error('[e-mail] boutique : échec', e);
    return false;
  }
}

/** Envoie au client et note le résultat sur la commande. Ne bloque jamais la commande. */
async function ecrireClient(c: CommandeEnregistree, m: { sujet: string; html: string }) {
  if (!c.email) return false;
  let statut = 'envoye';
  try {
    await envoyerEmail(env.RESEND_API_KEY, { ...m, to: c.email, replyTo: getClickCollect().emailCommandes, expediteur: env.COMMANDES_EXPEDITEUR });
  } catch (e) {
    console.error('[e-mail] client : échec', e);
    statut = e instanceof Error ? e.message : 'échec';
  }
  await noterEmail(env.DB, c.id, statut).catch((e) => console.error('[e-mail] statut non noté', e));
  return statut === 'envoye';
}

/** Données de la commande reprises dans les textes de l'admin. */
function valeurs(c: CommandeEnregistree): Valeurs {
  const montant = c.payeEnLigne ?? montantArrhes(c);
  return {
    nom: c.nom,
    date: formaterDate(c.date),
    créneau: c.creneau,
    montant: montant ? formaterPrix(montant) : '',
    'date limite': formaterDate(limiteArrhesDe(c)),
    téléphone: getReglages().telephone,
    occasion: c.evenement ?? '',
  };
}

/** Objet et mise en page communs : salutation, texte, `milieu`, retrait, plats, commentaire, `apres`, message de fin. */
function composer(c: CommandeEnregistree, origine: string, e: TexteEmail, { milieu = '', apres = '', pesee = false } = {}) {
  const r = getReglages();
  const v = valeurs(c);
  const { commun } = getTextesEmails();
  const ligne = (t?: string) => remplir(t, v).replace(/\s+/g, ' ');
  const note = pesee && c.lignes.some((l) => l.unite === 'kg' || l.aLaPesee) ? echapper(ligne(commun.pesee)) : '';
  return {
    sujet: ligne(e.objet),
    html: gabarit({
      origine,
      r,
      titre: ligne(e.titre),
      apercu: ligne(e.apercu),
      contenu: `
        ${paragraphesHtml(remplir(commun.bonjour, v))}
        ${paragraphesHtml(remplir(e.texte, v))}
        ${milieu}
        ${encadreRetrait(`${formaterDate(c.date)}, ${c.creneau}`, r, c.numero)}
        ${tableauLignes(c.lignes, c.total, note)}
        ${blocCommentaire('Votre commentaire', c.remarque)}
        ${apres}
        ${paragraphesHtml(remplir(e.fin, v))}`,
    }),
  };
}

const blocAppel = (c: CommandeEnregistree) => (aAppeler(c) ? paragraphesHtml(remplir(getTextesEmails().commun.appel, valeurs(c)), GRAS) : '');

/** Ce qu'il reste à faire pour les arrhes, avec le bouton de paiement s'il est ouvert. */
function blocArrhes(c: CommandeEnregistree, origine: string) {
  const t = getTextesEmails().arrhes;
  const v = valeurs(c);
  const montant = montantArrhes(c);
  const enLigne = peutPayerEnLigne(c);
  const reste = !montant || c.lignes.some((l) => l.aLaPesee) || c.total > montant;
  const suite = [enLigne ? t.enLigne : t.enBoutique, reste ? t.solde : ''].map((x) => remplir(x, v)).filter(Boolean).join(' ');
  return `
    ${paragraphesHtml(remplir(t.demande, v), GRAS)}
    ${paragraphesHtml(suite)}
    ${enLigne ? bouton(lienPaiement(origine, c.id), echapper(remplir(t.bouton, v))) : ''}`;
}

export function envoyerRecapitulatif(c: CommandeEnregistree, origine: string) {
  const t = getTextesEmails();
  if (attendArrhes(c)) {
    const dejaPaye = peutPayerEnLigne(c) ? paragraphesHtml(remplir(t.arrhes.dejaPaye, valeurs(c))) : '';
    return ecrireClient(c, composer(c, origine, t.commandeArrhes, { milieu: blocArrhes(c, origine) + dejaPaye, apres: blocAppel(c), pesee: true }));
  }
  return ecrireClient(c, composer(c, origine, t.commande, { apres: blocAppel(c) + paragraphesHtml(getClickCollect().mentionPaiement, GRAS), pesee: true }));
}

/** « Arrhes reçues, commande validée » : une seule fois, que le paiement soit en ligne ou en boutique. */
export async function envoyerValidation(c: CommandeEnregistree, origine: string) {
  if (!c.email || !(await reserverEnvoi(env.DB, c.id, 'validation'))) return false;
  const envoye = await ecrireClient(c, composer(c, origine, getTextesEmails().validation, { apres: blocAppel(c), pesee: true }));
  if (!envoye) await libererEnvoi(env.DB, c.id, 'validation').catch(() => {});
  return envoye;
}

export const envoyerRelance = (c: CommandeEnregistree, origine: string) =>
  ecrireClient(c, composer(c, origine, getTextesEmails().relance, { milieu: blocArrhes(c, origine) }));

/** Rappel une heure avant : réservé avant l'envoi, relâché en cas d'échec pour être retenté. */
export async function envoyerRappel(c: CommandeEnregistree, origine: string) {
  if (!c.email || !(await reserverEnvoi(env.DB, c.id, 'rappel'))) return false;
  const t = getTextesEmails().rappel;
  const apres = c.arrhesRecues && montantArrhes(c) ? paragraphesHtml(remplir(t.arrhes, valeurs(c))) : '';
  const envoye = await ecrireClient(c, composer(c, origine, t, { apres }));
  if (!envoye) await libererEnvoi(env.DB, c.id, 'rappel').catch(() => {});
  return envoye;
}
