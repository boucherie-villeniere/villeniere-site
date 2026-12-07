// @ts-check
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import keystatic from '@keystatic/astro';
import cloudflare from '@astrojs/cloudflare';
import sharp from 'sharp';
import { parse } from 'yaml';

// Aperçu du lien partagé (Messenger, WhatsApp…) : la photo principale de l'accueil en 1200 × 630.
// Une photo verticale est coupée un peu au-dessus du milieu, pour garder l'enseigne.
const imagePartage = {
  name: 'image-partage',
  hooks: {
    /** @param {{ dir: URL }} options */
    'astro:build:done': async ({ dir }) => {
      const { image } = parse(readFileSync(new URL('./src/content/accueil.yaml', import.meta.url), 'utf8'));
      const source = fileURLToPath(new URL(`./public${image || '/brand/facade.webp'}`, import.meta.url));
      const photo = await sharp(source).rotate().resize({ width: 1200, height: 630, fit: 'outside' }).toBuffer({ resolveWithObject: true });
      const { width, height } = photo.info;
      await sharp(photo.data)
        .extract({ left: Math.round((width - 1200) / 2), top: Math.round((height - 630) * 0.36), width: 1200, height: 630 })
        .jpeg({ quality: 84 })
        .toFile(fileURLToPath(new URL('./partage.jpg', dir)));
    },
  },
};

export default defineConfig({
  // Adresse publique : QR code du menu, aperçus de partage, référencement.
  // La même que SITE_URL dans wrangler.jsonc.
  site: 'https://www.boucherie-villeniere.fr',
  // Pages statiques par défaut ; seules l'API de commande et l'admin Keystatic tournent côté serveur.
  output: 'static',
  adapter: cloudflare(),
  integrations: [react(), keystatic(), imagePartage],
  trailingSlash: 'never',
  // Ancienne adresse de la page conseils.
  redirects: { '/nos-produits': '/nos-viandes' },
  // commander.html plutôt que commander/index.html : Cloudflare sert alors
  // /commander directement, sans redirection vers /commander/.
  build: { format: 'file' },
  vite: {
    // Pré-optimise React dès le démarrage : évite qu'un ré-optimisation à chaud
    // casse le formulaire de commande en développement (« _jsxDEV is not a function »).
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
  },
});
