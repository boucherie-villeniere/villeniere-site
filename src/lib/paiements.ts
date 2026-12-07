// Encaissement des arrhes : ouvre la page de paiement et enregistre le résultat.
import { env } from 'cloudflare:workers';
import { montantArrhes } from './arrhes';
import { formaterDate, formaterPrix } from './commande';
import { ecrireBoutique, envoyerValidation, lienPaiement } from './courriers';
import { getReglages } from './data';
import { bouton, echapper, gabarit } from './emails';
import { commandeParId, noterAlerte, noterPaiement, noterSession, type CommandeEnregistree } from './stockage';
import { creerSession, expirerSession, lireSession, stripeActif, type SessionStripe } from './stripe';

/** Adresse de la page Stripe ; null si la commande vient en fait d'être payée. */
export async function ouvrirPaiement(c: CommandeEnregistree, origine: string): Promise<string | null> {
  // Une seule page de paiement ouverte par commande : on ferme la précédente
  // pour que le client ne puisse pas payer deux fois depuis deux onglets.
  if (c.sessionStripe) {
    const avant = await lireSession(c.sessionStripe).catch(() => null);
    if (avant?.payment_status === 'paid') {
      await confirmerPaiement(avant, origine);
      return null;
    }
    if (avant?.status === 'open') await expirerSession(avant.id);
  }
  const session = await creerSession({
    commande: c.id,
    montant: montantArrhes(c)!,
    libelle: ['Arrhes — commande', c.evenement, c.numero && `n° ${c.numero}`].filter(Boolean).join(' '),
    description: `Boucherie Villenière, retrait le ${formaterDate(c.date)}, ${c.creneau}`,
    email: c.email,
    retour: lienPaiement(origine, c.id),
  });
  if (!session.url) throw new Error('Stripe n’a pas renvoyé d’adresse de paiement');
  if (await noterSession(env.DB, c.id, session.id, c.sessionStripe)) return session.url;
  // Un autre onglet vient d'ouvrir la sienne : on garde celle-là.
  await expirerSession(session.id);
  const autre = (await commandeParId(env.DB, c.id))?.sessionStripe;
  return autre ? (await lireSession(autre)).url : null;
}

/** Arrhes réglées en boutique ou commande annulée : le client ne doit plus pouvoir payer en ligne. */
export async function fermerPaiement(c: CommandeEnregistree, origine: string) {
  if (!c.sessionStripe || !stripeActif()) return;
  try {
    const s = await lireSession(c.sessionStripe);
    if (s.status === 'open') await expirerSession(s.id);
    else if (s.payment_status === 'paid') await confirmerPaiement(s, origine);
  } catch (e) {
    console.error('[paiement] fermeture impossible', e);
  }
}

/** Appelé au retour du client et par la notification de Stripe : sans effet la deuxième fois. */
export async function confirmerPaiement(s: SessionStripe, origine: string) {
  const id = s.metadata?.commande;
  if (!id || s.payment_status !== 'paid' || s.currency !== 'eur' || !s.amount_total) return;
  const avant = await commandeParId(env.DB, id);
  if (!avant) {
    console.error('[paiement] commande introuvable', s.id);
    return;
  }
  const ref = s.payment_intent ?? s.id;
  const montant = s.amount_total / 100;
  const resultat = await noterPaiement(env.DB, id, montant, ref);
  if (resultat === 'deja-note') {
    // Si l'e-mail n'était pas parti la première fois, on retente (sinon sans effet).
    if (avant.statut !== 'annulee') await envoyerValidation(avant, origine);
    return;
  }

  const probleme =
    resultat === 'autre-paiement' || avant.arrhesRecues
      ? 'Ce client avait déjà réglé ses arrhes : un des deux paiements est à rembourser.'
      : avant.statut === 'annulee'
        ? 'Cette commande était annulée : le paiement est à rembourser, ou la commande à rétablir.'
        : '';
  // Noté dans le planning d'abord : l'e-mail peut ne pas partir.
  if (probleme && !(await noterAlerte(env.DB, id, probleme, ref))) return;
  const c = (await commandeParId(env.DB, id))!;
  await ecrireBoutique({
    sujet: `${probleme ? 'À vérifier : ' : ''}arrhes payées en ligne, ${c.nom}`,
    html: gabarit({
      origine,
      r: getReglages(),
      titre: probleme ? 'Paiement à vérifier' : 'Arrhes reçues',
      apercu: `${c.nom} : ${formaterPrix(montant)} payés en ligne.`,
      contenu: `
        <p style="margin:0 0 14px"><strong style="color:#15181B">${echapper(c.nom)}</strong> a payé ${formaterPrix(montant)} en ligne pour sa commande${c.numero ? ` n°&nbsp;${c.numero}` : ''} du ${echapper(formaterDate(c.date))}, ${echapper(c.creneau)}.</p>
        ${probleme ? `<p style="margin:0 0 14px;padding:12px 16px;background:#f3dcd8;color:#15181B"><strong>${probleme}</strong> Le remboursement se fait dans Stripe (référence ${echapper(ref)}).</p>` : ''}
        ${bouton(`${origine}/commandes?jour=${c.date}#${c.id}`, 'Voir la commande')}`,
    }),
  });
  if (!probleme) await envoyerValidation(c, origine);
}
