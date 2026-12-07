// Plan du site pour les moteurs de recherche : seulement les pages affichées dans l'admin.
import type { APIRoute } from 'astro';
import { getTempsForts, pagesVisibles } from '../lib/data';

export const GET: APIRoute = ({ site }) => {
  const p = pagesVisibles();
  const pages = [
    '/',
    ...getTempsForts().map((t) => `/${t.slug}`),
    p.clickCollect && '/commander',
    p.nosProduits && '/nos-viandes',
    p.laBoucherie && '/la-boucherie',
    p.infosPratiques && '/infos-pratiques',
    '/mentions-legales',
  ].filter((x) => typeof x === 'string');
  const urls = pages.map((x) => `  <url><loc>${new URL(x, site).href}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
