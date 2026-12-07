// Paiement des arrhes par carte, sur la page sécurisée de Stripe (Checkout).
// Aucun numéro de carte ne passe par le site. Appels directs à l'API : pas de
// bibliothèque à embarquer.
//
// Secrets à saisir dans Cloudflare (Runtime variables and secrets) :
//   STRIPE_SECRET_KEY : clé secrète (sk_…) ou restreinte (rk_…, Checkout Sessions en écriture)
//   STRIPE_WEBHOOK_SECRET : whsec_…, donné à la création du webhook /api/stripe
// Sans la clé, le site ne propose que le règlement en boutique.

import { env } from 'cloudflare:workers';

export interface SessionStripe {
  id: string;
  url: string | null;
  status: 'open' | 'complete' | 'expired';
  payment_status: 'paid' | 'unpaid' | 'no_payment_required';
  amount_total: number | null;
  currency: string | null;
  payment_intent: string | null;
  metadata: Record<string, string> | null;
}

/** Les deux secrets sont exigés : sans webhook, un client qui ferme l'onglet resterait « non payé ». */
export const stripeActif = () => !!(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);

/** Version figée : une évolution de l'API Stripe ne doit pas casser le paiement. */
const VERSION_API = '2026-11-18.endive';

async function appeler<T>(chemin: string, champs?: Record<string, string>): Promise<T> {
  const res = await fetch(`${env.STRIPE_API || 'https://api.stripe.com'}/v1/${chemin}`, {
    method: champs ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'Stripe-Version': VERSION_API, ...(champs ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    ...(champs ? { body: new URLSearchParams(champs) } : {}),
  });
  if (!res.ok) throw new Error(`Stripe ${res.status} : ${(await res.text()).slice(0, 300)}`);
  return res.json() as Promise<T>;
}

export function creerSession(o: { commande: string; montant: number; libelle: string; description: string; email: string | null; retour: string }) {
  return appeler<SessionStripe>('checkout/sessions', {
    mode: 'payment',
    locale: 'fr',
    submit_type: 'pay',
    // Carte seulement : le paiement est confirmé tout de suite.
    'allowed_payment_method_types[0]': 'card',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'eur',
    'line_items[0][price_data][unit_amount]': String(Math.round(o.montant * 100)),
    'line_items[0][price_data][product_data][name]': o.libelle,
    'line_items[0][price_data][product_data][description]': o.description,
    'metadata[commande]': o.commande,
    'payment_intent_data[metadata][commande]': o.commande,
    'payment_intent_data[description]': `${o.libelle} — ${o.description}`,
    ...(o.email ? { customer_email: o.email } : {}),
    success_url: `${o.retour}?session={CHECKOUT_SESSION_ID}`,
    cancel_url: o.retour,
    expires_at: String(Math.floor(Date.now() / 1000) + 3600),
  });
}

const idSession = (id: string) => {
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) throw new Error('Session Stripe invalide');
  return id;
};
export const lireSession = (id: string) => appeler<SessionStripe>(`checkout/sessions/${idSession(id)}`);
export const expirerSession = (id: string) => appeler<SessionStripe>(`checkout/sessions/${idSession(id)}/expire`, {});

/** Vérifie que la notification vient bien de Stripe (signature HMAC, moins de 5 minutes). */
export async function signatureValide(corps: string, entete: string | null, secret: string, maintenant = Date.now()) {
  const morceaux = (entete ?? '').split(',').map((m) => m.trim().split('='));
  const t = morceaux.find(([k]) => k === 't')?.[1];
  const signatures = morceaux.filter(([k]) => k === 'v1').map(([, v]) => v ?? '');
  if (!t || !/^\d+$/.test(t) || Math.abs(maintenant / 1000 - Number(t)) > 300) return false;
  const enc = new TextEncoder();
  const cle = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const s of signatures) {
    if (!/^[0-9a-f]{64}$/.test(s)) continue;
    const octets = new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)));
    if (await crypto.subtle.verify('HMAC', cle, octets, enc.encode(`${t}.${corps}`))) return true;
  }
  return false;
}
