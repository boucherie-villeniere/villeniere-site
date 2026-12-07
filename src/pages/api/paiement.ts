import type { APIRoute } from 'astro';
import { stripeActif } from '../../lib/stripe';

export const prerender = false;

// Les pages sont statiques : le formulaire demande ici si le paiement en ligne est ouvert.
export const GET: APIRoute = () =>
  new Response(JSON.stringify({ enLigne: stripeActif() }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
