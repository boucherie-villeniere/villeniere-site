// Typographie française des textes saisis dans l'admin : une ligne ne commence jamais
// par « ? » ou « : », et « 7 heures » ou un téléphone ne sont pas coupés en deux.

/** Textes courants seulement : les noms de produits, d'occasions et les créneaux servent aussi d'identifiants. */
const CHAMPS = new Set([
  'titre', 'texte', 'sousTitre', 'chapo', 'accroche', 'intro', 'note', 'detail', 'description', 'conseil', 'message', 'mentionArrhes',
  'mentionAllergenes', 'piedDeCarte', 'mentionPaiement', 'messageFin', 'questionViande', 'questionCuisson', 'mediateur', 'hebergeur',
]);

export const typographier = (s: string) =>
  s
    .replace(/,?[^\S\n]*\.{3}/g, '…')
    .replace(/(?<=\p{L})'(?=\p{L})/gu, '’')
    .replace(/(?<=\p{L})!/gu, '\u00a0!')
    .replace(/ +(?=[?!:;»€%])/g, '\u00a0')
    .replace(/« +/g, '«\u00a0')
    .replace(/(?<=\d) (?=[\p{L}\d])/gu, '\u00a0');

/** Applique la typographie aux champs de texte, à tous les niveaux d'un fichier de contenu. */
export function soignerTextes<T>(valeur: T): T {
  if (Array.isArray(valeur)) return valeur.map(soignerTextes) as T;
  if (!valeur || typeof valeur !== 'object' || valeur instanceof Date) return valeur;
  return Object.fromEntries(Object.entries(valeur).map(([k, v]) => [k, typeof v === 'string' ? (CHAMPS.has(k) ? typographier(v) : v) : soignerTextes(v)])) as T;
}
