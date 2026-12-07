// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import keystatic from '@keystatic/astro';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  // Adresse publique : QR code du menu, aperçus de partage, référencement.
  // À remplacer par https://www.boucherie-villeniere.fr quand le domaine sera branché,
  // en même temps que SITE_URL dans wrangler.jsonc.
  site: 'https://villeniere.christelle.workers.dev',
  // Pages statiques par défaut ; seules l'API de commande et l'admin Keystatic tournent côté serveur.
  output: 'static',
  adapter: cloudflare(),
  integrations: [react(), keystatic()],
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
