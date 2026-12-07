import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { arrhesPour, limiteArrhesDe, peutPayerEnLigne } from '../../lib/arrhes';
import { ecrireBoutique, envoyerRecapitulatif } from '../../lib/courriers';
import { getClickCollect, getProduitsVente, getReglages, getTempsForts, pagesVisibles } from '../../lib/data';
import { platsDeLaCommande, reglesEvenement } from '../../lib/evenement';
import { formaterDate, formaterPrix, libelleTotal, maintenantParis, validerCommande, versCommandables, type Commande } from '../../lib/commande';
import { bouton, encadreRetrait, echapper, gabarit, tableauLignes } from '../../lib/emails';
import { ouvrirPaiement } from '../../lib/paiements';
import { commandeParId, enregistrerCommande, type CommandeEnregistree } from '../../lib/stockage';

export const prerender = false;

const reponse = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const LIGNES_MAX = 60;

/** Ne garde que les champs attendus, du bon type, et regroupe les lignes identiques. */
function assainir(brut: unknown): Partial<Commande> {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const texte = (x: unknown) => (typeof x === 'string' ? x.trim() : '');
  const quantites = new Map<string, number>();
  for (const l of Array.isArray(o.lignes) ? o.lignes : []) {
    if (typeof l?.slug !== 'string' || !Number.isInteger(l.quantite) || l.quantite <= 0) continue;
    quantites.set(l.slug, (quantites.get(l.slug) ?? 0) + l.quantite);
  }
  return {
    evenement: texte(o.evenement) || undefined,
    date: texte(o.date),
    creneau: texte(o.creneau),
    nom: texte(o.nom),
    telephone: texte(o.telephone),
    email: texte(o.email) || undefined,
    remarque: texte(o.remarque) || undefined,
    sms: o.sms === true,
    paiement: o.paiement === 'en-ligne' ? 'en-ligne' : 'boutique',
    envoi: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(texte(o.envoi)) ? texte(o.envoi) : undefined,
    lignes: [...quantites].map(([slug, quantite]) => ({ slug, quantite })),
  };
}

export const POST: APIRoute = async ({ request }) => {
  let commande: Partial<Commande>;
  try {
    commande = assainir(await request.json());
  } catch {
    return reponse(400, { erreur: 'Requête invalide.' });
  }

  if ((commande.lignes ?? []).length > LIGNES_MAX) return reponse(422, { erreur: 'Votre commande est trop longue : appelez-nous, on s’en occupe.' });

  const cc = getClickCollect();
  const r = getReglages();
  // Commande de la carte d'un temps fort (ex. Noël) ou click & collect habituel.
  const evenement = commande.evenement ? getTempsForts().find((t) => t.slug === commande.evenement) : undefined;
  if (commande.evenement && !evenement) return reponse(422, { erreur: 'Cette carte n’est plus disponible.' });
  if (!evenement && !pagesVisibles().clickCollect) return reponse(422, { erreur: 'Le click & collect n’est pas encore ouvert.' });
  const plats = evenement ? platsDeLaCommande(evenement, commande.lignes ?? []) : versCommandables(getProduitsVente());
  if (evenement && plats.length === 0) return reponse(422, { erreur: 'Un des produits choisis n’est plus disponible : merci de recharger la page.' });
  const regles = evenement ? reglesEvenement(evenement, cc) : cc;
  const resultat = validerCommande(commande, regles, plats);
  if (!resultat.ok) return reponse(422, { erreur: resultat.erreur });

  const { lignes, total } = resultat;
  const c = commande as Commande;
  const quand = `${formaterDate(c.date)}, ${c.creneau}`;
  const auPoids = lignes.some((l) => l.unite === 'kg' || l.aLaPesee);
  const arrhes = evenement?.carte?.commande?.mentionArrhes?.trim();
  // Les arrhes se suivent par e-mail (lien de paiement, relance, confirmation).
  if (arrhes && !c.email?.trim()) return reponse(422, { erreur: 'Merci d’indiquer votre e-mail : vous y recevrez la confirmation de votre commande.' });
  const montant = arrhesPour(evenement, lignes);
  const etiquette = evenement ? `${evenement.nom} — ` : '';
  // Les e-mails portent l'adresse publique ; le paiement ramène le client là où il a commandé.
  const origine = env.SITE_URL;

  // 1. On enregistre la commande (planning /commandes). Si la base est
  //    indisponible, l'e-mail à la boucherie part quand même : rien n'est perdu.
  let enregistree: CommandeEnregistree | null = null;
  let nouvelle = true;
  try {
    const resultatBase = await enregistrerCommande(env.DB, {
      date: c.date,
      creneau: c.creneau,
      nom: c.nom.trim(),
      telephone: c.telephone.trim(),
      email: c.email?.trim() || null,
      remarque: c.remarque?.trim() || null,
      lignes,
      total,
      evenement: evenement?.nom ?? null,
      sms: c.sms === true,
      arrhes: montant,
    }, c.envoi);
    nouvelle = resultatBase.nouvelle;
    enregistree = await commandeParId(env.DB, resultatBase.id);
  } catch (e) {
    console.error('[commande] échec enregistrement', e);
  }

  const urgent = !!arrhes && !!enregistree && limiteArrhesDe(enregistree) <= maintenantParis().date;

  // 2. E-mail à la boucherie.
  const pourBoucherie = gabarit({
    origine,
    r,
    titre: evenement ? `Nouvelle commande ${evenement.nom}` : 'Nouvelle commande',
    apercu: `${c.nom} — ${quand} — ${libelleTotal(lignes)}`,
    contenu: `
      ${encadreRetrait(quand, r)}
      <p style="margin:0 0 4px"><strong style="color:#15181B">${echapper(c.nom)}</strong></p>
      <p style="margin:0 0 20px"><a href="tel:${echapper(c.telephone.replace(/\s/g, ''))}" style="color:#15181B">${echapper(c.telephone)}</a>${
        c.email ? `<br><a href="mailto:${echapper(c.email)}" style="color:#15181B">${echapper(c.email)}</a>` : ''
      }</p>
      ${tableauLignes(lignes, total, auPoids ? '* au poids : montant estimé, ajusté à la pesée' : '')}
      ${c.remarque ? `<p style="margin:0 0 24px;padding:12px 16px;background:#faf7f1;border-left:3px solid #c2a063"><strong>Commentaire du client :</strong><br>${echapper(c.remarque).replace(/\n/g, '<br>')}</p>` : ''}
      ${lignes.some((l) => l.aLaPesee) ? `<p style="margin:0 0 24px;padding:12px 16px;background:#f3dcd8;color:#15181B"><strong>Produits au poids : client à appeler avant de couper</strong>${arrhes ? ', une fois les arrhes reçues' : ''}.</p>` : ''}
      ${arrhes ? `<p style="margin:0 0 24px"><strong style="color:#15181B">En attente des arrhes${montant ? ` (${formaterPrix(montant)})` : ''}.</strong> ${c.paiement === 'en-ligne' ? 'Le client a choisi de payer en ligne : vous serez prévenus dès réception.' : 'Le client a choisi de régler en boutique.'} La commande reste grisée dans le planning en attendant.</p>` : ''}
      ${urgent ? '<p style="margin:0 0 24px;padding:12px 16px;background:#f3dcd8;color:#15181B"><strong>Retrait très proche : aucune relance n’a le temps de partir. Appelez le client si les arrhes n’arrivent pas.</strong></p>' : ''}
      ${enregistree ? bouton(`${origine}/commandes?jour=${c.date}`, 'Voir le planning') : ''}`,
  });
  const prevenue = !nouvelle || await ecrireBoutique({ sujet: `${urgent ? 'Retrait proche, arrhes à recevoir : c' : 'C'}ommande ${etiquette}${c.nom} — ${quand}`, html: pourBoucherie, replyTo: c.email?.trim() || undefined });
  if (!enregistree) {
    if (!prevenue) return reponse(502, { erreur: 'La commande n’a pas pu être transmise. Merci de réessayer ou de nous appeler.' });
    return reponse(200, { ok: true, total, totalAffiche: libelleTotal(lignes) });
  }

  // 3. Récapitulatif au client. Son échec n'annule pas la commande : il est noté dans le planning.
  if (nouvelle) await envoyerRecapitulatif(enregistree, origine);

  // 4. Arrhes en ligne : on ouvre la page de paiement. Si Stripe ne répond pas,
  //    la commande reste enregistrée et le client garde le lien pour payer.
  let paiement: string | null = null;
  const payable = peutPayerEnLigne(enregistree);
  if (payable && c.paiement === 'en-ligne') {
    paiement = await ouvrirPaiement(enregistree, new URL(request.url).origin).catch((e) => {
      console.error('[commande] paiement non ouvert', e);
      return null;
    });
  }

  // Pas de données personnelles dans les journaux.
  console.info(`[commande] ${quand} — ${lignes.map((l) => `${l.quantite}× ${l.nom}`).join(', ')} — ${libelleTotal(lignes)}`);
  return reponse(200, { ok: true, total, totalAffiche: libelleTotal(lignes), paiement, lienArrhes: payable ? `/paiement/${enregistree.id}` : null });
};
