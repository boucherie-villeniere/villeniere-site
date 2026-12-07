import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { confirmerPaiement } from '../../lib/paiements';
import { signatureValide, type SessionStripe } from '../../lib/stripe';

export const prerender = false;

// Notification de Stripe (webhook) : enregistre le paiement même si le client
// a fermé la page avant de revenir sur le site. Événements à cocher dans
// Stripe : checkout.session.completed.
export const POST: APIRoute = async ({ request }) => {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response('non configuré', { status: 503 });
  const corps = await request.text();
  if (!(await signatureValide(corps, request.headers.get('stripe-signature'), secret))) return new Response('signature invalide', { status: 400 });
  const evenement = JSON.parse(corps) as { type: string; data: { object: SessionStripe } };
  try {
    if (evenement.type === 'checkout.session.completed') await confirmerPaiement(evenement.data.object, new URL(request.url).origin);
  } catch (e) {
    // Réponse en erreur : Stripe renverra la notification plus tard.
    console.error('[stripe] échec', e);
    return new Response('erreur', { status: 500 });
  }
  return new Response('ok');
};
