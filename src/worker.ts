// Point d'entrée du Worker Cloudflare : le site Astro (fetch) + les tâches
// planifiées (scheduled, tous les quarts d'heure, voir "triggers" dans wrangler.jsonc) :
// rappels une heure avant le retrait, récapitulatif de 8 h, relances d'arrhes de 10 h,
// sauvegarde des commandes à venir à 20 h.
import { handle } from '@astrojs/cloudflare/handler';
import { ADMIN } from './lib/acces';
import { ajouterJours, maintenantParis } from './lib/commande';
import { attendArrhes, jourParisDe, limiteArrhesDe } from './lib/arrhes';
import { envoyerRappel, envoyerRelance } from './lib/courriers';
import { getClickCollect, getReglages, pagesVisibles } from './lib/data';
import { envoyerEmail } from './lib/emails';
import { jourDeRetrait, recapDuJour } from './lib/recap';
import { rappelDu, relanceDue } from './lib/echeances';
import { sauvegarde } from './lib/sauvegarde';
import { commandesEntre, commandesSansArrhes, noterRelance, purgerCommandes, trierParCreneau } from './lib/stockage';

/** Heure (Paris) d'envoi du récapitulatif. */
const HEURE_RECAP = 8;
/** Heure (Paris) des relances d'arrhes. */
const HEURE_RELANCE = 10;
/** Heure (Paris) de la sauvegarde envoyée à la boutique, après la fermeture. */
const HEURE_SAUVEGARDE = 20;
/** Durée de conservation annoncée dans les mentions légales : trois mois après le retrait. */
const JOURS_CONSERVATION = 90;

/** Un échec sur une commande n'empêche pas de traiter les suivantes. */
async function rappeler(env: Env, date: string, now: Date) {
  for (const c of await commandesEntre(env.DB, date, date)) {
    if (!c.email || c.rappelEnvoyeLe || c.statut === 'annulee' || c.statut === 'retiree' || attendArrhes(c) || !rappelDu(c, now)) continue;
    await envoyerRappel(c, env.SITE_URL).catch((e) => console.error('[rappel] échec', c.id, e));
  }
}

async function relancer(env: Env, aujourdhui: string) {
  for (const c of await commandesSansArrhes(env.DB, aujourdhui)) {
    // Commandes d'avant ce suivi (arrhes non figées) : peut-être déjà réglées sans être cochées, on ne relance qu'à la main.
    if (!c.email || c.arrhes === null || !attendArrhes(c)) continue;
    if (!relanceDue({ creeLe: jourParisDe(c.creeLe), derniere: c.relanceLe, limite: limiteArrhesDe(c), aujourdhui })) continue;
    try {
      if (await envoyerRelance(c, env.SITE_URL)) await noterRelance(env.DB, c.id, aujourdhui);
    } catch (e) {
      console.error('[relance] échec', c.id, e);
    }
  }
}

async function sauvegarder(env: Env, date: string) {
  const cc = getClickCollect();
  const commandes = (await commandesEntre(env.DB, ajouterJours(date, 1), '9999-12-31')).filter((c) => c.statut !== 'annulee' && c.statut !== 'retiree');
  if (commandes.length === 0) return;
  const message = sauvegarde({ date, commandes: trierParCreneau(commandes, cc.creneaux), r: getReglages(), origine: env.SITE_URL });
  await envoyerEmail(env.RESEND_API_KEY, { ...message, to: cc.emailCommandes, expediteur: env.COMMANDES_EXPEDITEUR });
  console.info(`[sauvegarde] ${commandes.length} commande(s)`);
}

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (/(^|\.)boucherie-villeniere\.fr$/.test(url.hostname) && /^\/(api\/)?keystatic(\/|$)/.test(url.pathname)) {
      return Response.redirect(ADMIN + url.pathname + url.search, 302);
    }
    return handle(request, env, ctx);
  },

  async scheduled(controleur, env, ctx) {
    const now = new Date(controleur.scheduledTime);
    const { date, heure, minutes } = maintenantParis(now);
    const debutHeure = minutes % 60 < 15;

    ctx.waitUntil(rappeler(env, date, now).catch((e) => console.error('[rappel] échec', e)));
    if (heure === HEURE_RELANCE && debutHeure) ctx.waitUntil(relancer(env, date).catch((e) => console.error('[relance] échec', e)));
    if (heure === HEURE_SAUVEGARDE && debutHeure) ctx.waitUntil(sauvegarder(env, date).catch((e) => console.error('[sauvegarde] échec', e)));
    if (heure !== HEURE_RECAP || !debutHeure) return;

    // Tous les jours, y compris quand la boutique est fermée.
    ctx.waitUntil(
      purgerCommandes(env.DB, ajouterJours(date, -JOURS_CONSERVATION))
        .then((n) => console.info(`[purge] ${n} commande(s) supprimée(s)`))
        .catch((e) => console.error('[purge] échec', e)),
    );

    const cc = getClickCollect();
    if (!cc.actif || !jourDeRetrait(date, cc)) return;

    ctx.waitUntil(
      (async () => {
        const commandes = await commandesEntre(env.DB, date, date);
        // Click & collect pas encore ouvert : pas d'e-mail « aucune commande » tous les matins.
        if (commandes.length === 0 && !pagesVisibles().clickCollect) return;
        const { sujet, html } = recapDuJour({ date, commandes, cc, r: getReglages(), origine: env.SITE_URL });
        await envoyerEmail(env.RESEND_API_KEY, { to: cc.emailCommandes, sujet, html, expediteur: env.COMMANDES_EXPEDITEUR });
        console.info(`[récap] ${date} : ${commandes.length} commande(s)`);
      })().catch((e) => console.error('[récap] échec', e)),
    );
  },
} satisfies ExportedHandler<Env>;
