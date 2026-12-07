// E-mails envoyés au client après sa commande : récapitulatif, arrhes reçues,
// relance des arrhes, rappel une heure avant le retrait. Chaque envoi est noté
// sur la commande : la boutique voit dans le planning si un e-mail n'est pas parti.

import { env } from 'cloudflare:workers';
import { attendArrhes, limiteArrhesDe, montantArrhes, peutPayerEnLigne } from './arrhes';
import { formaterDate, formaterPrix, MESSAGE_APPEL } from './commande';
import { getClickCollect, getReglages } from './data';
import { bouton, echapper, encadreRetrait, envoyerEmail, gabarit, paragraphesHtml, tableauLignes } from './emails';
import { aAppeler, libererEnvoi, noterEmail, reserverEnvoi, type CommandeEnregistree } from './stockage';

export const lienPaiement = (origine: string, id: string) => `${origine}/paiement/${id}`;
const quand = (c: CommandeEnregistree) => `${formaterDate(c.date)}, ${c.creneau}`;
const fort = (t: string) => `<strong style="color:#15181B">${echapper(t)}</strong>`;
const p = (html: string) => `<p style="margin:0 0 14px">${html}</p>`;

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

/** Ce qu'il reste à faire pour les arrhes, avec le bouton de paiement s'il est ouvert. */
function blocArrhes(c: CommandeEnregistree, origine: string) {
  const montant = montantArrhes(c);
  const somme = montant ? formaterPrix(montant) : 'les arrhes';
  const limite = formaterDate(limiteArrhesDe(c));
  const enLigne = peutPayerEnLigne(c);
  const reste = !montant || c.lignes.some((l) => l.aLaPesee) || c.total > montant;
  return `
    ${p(`${fort(`Pour valider votre commande, il reste à régler ${montant ? `${somme} d’arrhes` : somme}, au plus tard le ${limite}.`)} ${
      enLigne ? 'En ligne par carte avec le bouton ci-dessous, ou directement en boutique.' : 'Le règlement se fait en boutique.'
    }${reste ? ' Le solde se règle au retrait.' : ''}`)}
    ${enLigne ? bouton(lienPaiement(origine, c.id), `Régler ${somme} en ligne`) : ''}`;
}

export function envoyerRecapitulatif(c: CommandeEnregistree, origine: string) {
  const cc = getClickCollect();
  const r = getReglages();
  const attend = attendArrhes(c);
  const auPoids = c.lignes.some((l) => l.unite === 'kg' || l.aLaPesee);
  return ecrireClient(c, {
    sujet: cc.emailClientObjet || 'Votre commande à la boucherie Villenière',
    html: gabarit({
      origine,
      r,
      titre: cc.emailClientTitre || 'Merci pour votre commande !',
      apercu: attend ? `Commande enregistrée pour ${quand(c)}. Elle sera validée à réception des arrhes.` : `Votre commande sera prête ${quand(c)}.`,
      contenu: `
        ${p(`Bonjour ${echapper(c.nom)},`)}
        ${attend ? p('Nous avons bien enregistré votre commande.') : paragraphesHtml(cc.emailClientIntro || 'Nous avons bien reçu votre commande, nous vous la préparons avec soin.')}
        ${attend ? blocArrhes(c, origine) + (peutPayerEnLigne(c) ? p('Vous venez de payer en ligne ? Vous recevez une confirmation à part.') : '') : ''}
        ${encadreRetrait(quand(c), r)}
        ${tableauLignes(c.lignes, c.total, auPoids ? '* au poids : le montant exact est ajusté à la pesée' : '')}
        ${aAppeler(c) ? p(fort(MESSAGE_APPEL)) : ''}
        ${!attend && cc.mentionPaiement ? p(fort(cc.mentionPaiement)) : ''}
        ${paragraphesHtml(cc.emailClientFin || 'Un empêchement ? Appelez-nous, tout simplement. À très vite à la boutique !')}`,
    }),
  });
}

/** « Arrhes reçues, commande validée » : une seule fois, que le paiement soit en ligne ou en boutique. */
export async function envoyerValidation(c: CommandeEnregistree, origine: string) {
  if (!c.email || !(await reserverEnvoi(env.DB, c.id, 'validation'))) return false;
  const r = getReglages();
  const montant = c.payeEnLigne ?? montantArrhes(c);
  const envoye = await ecrireClient(c, {
    sujet: 'Arrhes reçues : votre commande est validée',
    html: gabarit({
      origine,
      r,
      titre: 'Votre commande est validée',
      apercu: `Nous avons bien reçu vos arrhes. Retrait : ${quand(c)}.`,
      contenu: `
        ${p(`Bonjour ${echapper(c.nom)},`)}
        ${p(`Nous avons bien reçu vos arrhes${montant ? ` de ${fort(formaterPrix(montant))}` : ''}. Elles seront déduites du total au retrait.`)}
        ${encadreRetrait(quand(c), r)}
        ${tableauLignes(c.lignes, c.total, c.lignes.some((l) => l.aLaPesee) ? '* au poids : le montant exact est ajusté à la pesée' : '')}
        ${aAppeler(c) ? p(fort(MESSAGE_APPEL)) : ''}
        ${paragraphesHtml(getClickCollect().emailClientFin || 'À très vite à la boutique !')}`,
    }),
  });
  if (!envoye) await libererEnvoi(env.DB, c.id, 'validation').catch(() => {});
  return envoye;
}

export function envoyerRelance(c: CommandeEnregistree, origine: string) {
  const r = getReglages();
  return ecrireClient(c, {
    sujet: `Votre commande ${c.evenement ?? ''} attend ses arrhes`.replace(/\s+/g, ' '),
    html: gabarit({
      origine,
      r,
      titre: 'Il ne manque que vos arrhes',
      apercu: `Votre commande pour ${quand(c)} n’est pas encore validée.`,
      contenu: `
        ${p(`Bonjour ${echapper(c.nom)},`)}
        ${p('Votre commande est bien enregistrée, mais nous n’avons pas encore reçu vos arrhes : elle n’est pas encore validée.')}
        ${blocArrhes(c, origine)}
        ${encadreRetrait(quand(c), r)}
        ${tableauLignes(c.lignes, c.total)}
        ${p(`Vous avez déjà réglé, ou vous souhaitez annuler ? Appelez-nous${r.telephone ? ` au ${echapper(r.telephone)}` : ''}.`)}`,
    }),
  });
}

/** Rappel une heure avant : réservé avant l'envoi, relâché en cas d'échec pour être retenté. */
export async function envoyerRappel(c: CommandeEnregistree, origine: string) {
  if (!c.email || !(await reserverEnvoi(env.DB, c.id, 'rappel'))) return false;
  const r = getReglages();
  const envoye = await ecrireClient(c, {
    sujet: `C’est aujourd’hui : votre commande à retirer ${c.creneau}`,
    html: gabarit({
      origine,
      r,
      titre: 'À tout à l’heure !',
      apercu: `Votre commande vous attend à la boutique, ${c.creneau}.`,
      contenu: `
        ${p(`Bonjour ${echapper(c.nom)},`)}
        ${p('Petit rappel : vous venez chercher votre commande aujourd’hui.')}
        ${encadreRetrait(quand(c), r)}
        ${tableauLignes(c.lignes, c.total)}
        ${c.arrhesRecues && montantArrhes(c) ? p(`Vos arrhes (${formaterPrix(c.payeEnLigne ?? montantArrhes(c)!)}) seront déduites du total.`) : ''}
        ${p(`Un contretemps ? Appelez-nous${r.telephone ? ` au ${echapper(r.telephone)}` : ''}.`)}`,
    }),
  });
  if (!envoye) await libererEnvoi(env.DB, c.id, 'rappel').catch(() => {});
  return envoye;
}
