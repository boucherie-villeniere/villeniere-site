// Recherche du planning : par nom, téléphone ou numéro de commande.

const simplifier = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9@.]+/g, ' ').trim();
/** « +33 6 12… » et « 06.12… » donnent les mêmes chiffres. */
export const chiffresTelephone = (s: string) => s.trim().replace(/^(\+|00)33\s*(\(0\))?/, '0').replace(/\D/g, '').replace(/^00/, '0');

/** Commandes correspondant à la saisie, celle dont c'est exactement le numéro en premier. */
export function chercher<T extends { numero: number | null; nom: string; telephone: string; email: string | null }>(commandes: T[], saisie: string): T[] {
  const q = saisie.trim().replace(/^(commande\s*)?(n\s*[°º]|n(?=\s*\d)|#)\s*/i, '');
  if (!q) return [];
  if (/^[\d\s.+()/-]+$/.test(q)) {
    const n = chiffresTelephone(q);
    if (!n) return [];
    const exact = commandes.filter((c) => String(c.numero) === n);
    // Moins de quatre chiffres : presque tous les téléphones correspondraient.
    return n.length < 4 ? exact : [...exact, ...commandes.filter((c) => !exact.includes(c) && chiffresTelephone(c.telephone).includes(n))];
  }
  const mots = simplifier(q).split(' ').filter(Boolean);
  return mots.length ? commandes.filter((c) => mots.every((m) => simplifier(`${c.nom} ${c.email ?? ''}`).includes(m))) : [];
}
