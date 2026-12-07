// Textes des e-mails envoyés au client : modifiables dans l'admin (écran « E-mails »).
// Les mots entre crochets sont remplacés à l'envoi par les données de la commande.

export interface TexteEmail {
  objet?: string;
  titre?: string;
  apercu?: string;
  texte?: string;
  fin?: string;
}

export interface TextesEmails {
  commandeArrhes: TexteEmail;
  commande: TexteEmail;
  relance: TexteEmail;
  validation: TexteEmail;
  rappel: TexteEmail & { arrhes?: string };
  arrhes: { demande?: string; enLigne?: string; enBoutique?: string; solde?: string; bouton?: string; dejaPaye?: string };
  commun: { bonjour?: string; appel?: string; pesee?: string; indesirables?: string };
}

/** Textes d'origine : proposés dans l'admin, et repris si un texte indispensable manque. */
export const TEXTES_DEFAUT = {
  commandeArrhes: {
    objet: 'Votre commande à la boucherie Villenière',
    titre: 'Merci pour votre commande !',
    apercu: 'Commande enregistrée pour [date], [créneau]. Elle sera validée à réception des arrhes.',
    texte: 'Nous avons bien enregistré votre commande.',
    fin: 'Un empêchement ? Appelez-nous, tout simplement. À très vite à la boutique !',
  },
  commande: {
    objet: 'Votre commande à la boucherie Villenière',
    titre: 'Merci pour votre commande !',
    apercu: 'Votre commande sera prête [date], [créneau].',
    texte: 'Nous avons bien reçu votre commande, nous vous la préparons avec soin.',
    fin: 'Un empêchement ? Appelez-nous, tout simplement. À très vite à la boutique !',
  },
  relance: {
    objet: 'Votre commande [occasion] attend ses arrhes',
    titre: 'Il ne manque que vos arrhes',
    apercu: 'Votre commande pour [date], [créneau] n’est pas encore validée.',
    texte: 'Votre commande est bien enregistrée, mais nous n’avons pas encore reçu vos arrhes : elle n’est pas encore validée.',
    fin: 'Vous avez déjà réglé, ou vous souhaitez annuler ? Appelez-nous au [téléphone].',
  },
  validation: {
    objet: 'Arrhes reçues : votre commande est validée',
    titre: 'Votre commande est validée',
    apercu: 'Nous avons bien reçu vos arrhes. Retrait : [date], [créneau].',
    texte: 'Nous avons bien reçu vos arrhes de [montant]. Elles seront déduites du total au retrait.',
    fin: 'Un empêchement ? Appelez-nous, tout simplement. À très vite à la boutique !',
  },
  rappel: {
    objet: 'C’est aujourd’hui : votre commande à retirer [créneau]',
    titre: 'À tout à l’heure !',
    apercu: 'Votre commande vous attend à la boutique, [créneau].',
    texte: 'Petit rappel : vous venez chercher votre commande aujourd’hui.',
    arrhes: 'Vos arrhes ([montant]) seront déduites du total.',
    fin: 'Un contretemps ? Appelez-nous au [téléphone].',
  },
  arrhes: {
    demande: 'Pour valider votre commande, il reste à régler [montant] d’arrhes, au plus tard le [date limite].',
    enLigne: 'En ligne par carte avec le bouton ci-dessous, ou directement en boutique.',
    enBoutique: 'Le règlement se fait en boutique.',
    solde: 'Le solde se règle au retrait.',
    bouton: 'Régler [montant] en ligne',
    dejaPaye: 'Vous venez de payer en ligne ? Vous recevez une confirmation à part.',
  },
  commun: {
    bonjour: 'Bonjour [nom],',
    appel: 'Pour les produits au poids, nous vous appellerons avant de les préparer, afin de confirmer les quantités avec vous.',
    pesee: '* au poids : le montant exact est ajusté à la pesée',
    indesirables: 'Vous allez recevoir un e-mail de confirmation. Pensez à regarder dans vos indésirables.',
  },
} satisfies TextesEmails;

/** Sans eux, l'e-mail n'a plus de sens : vides, ils reprennent le texte d'origine. */
const INDISPENSABLES = ['objet', 'titre', 'demande', 'bouton', 'appel'];
export const estIndispensable = (champ: string) => INDISPENSABLES.includes(champ);

/** Un texte facultatif laissé vide dans l'admin n'est pas enregistré : il n'est pas affiché. */
export function completerTextes(saisis: Partial<TextesEmails> | null): TextesEmails {
  const s = (saisis ?? {}) as Record<string, Record<string, string> | undefined>;
  return Object.fromEntries(
    Object.entries(TEXTES_DEFAUT).map(([groupe, champs]) => [
      groupe,
      Object.fromEntries(Object.entries(champs).map(([champ, defaut]) => [champ, s[groupe]?.[champ]?.trim() || (estIndispensable(champ) ? defaut : '')])),
    ]),
  ) as unknown as TextesEmails;
}

export const MOTS = ['nom', 'date', 'créneau', 'montant', 'date limite', 'téléphone', 'occasion'] as const;
export type Valeurs = Partial<Record<(typeof MOTS)[number], string>>;

const simplifier = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Faux si un mot entre crochets n'existe pas (faute de frappe) : le client le verrait tel quel. */
export const MOTS_VALIDES = /^(?:[^[\]]|\[(?:nom|date|cr[ée]neau|montant|date limite|t[ée]l[ée]phone|occasion)\])*$/i;

/** « Bonjour [nom] » → « Bonjour Marie ». Une donnée absente disparaît avec le petit mot qui l'annonce. */
export function remplir(texte: string | undefined, valeurs: Valeurs) {
  const connues = new Map(MOTS.map((m) => [simplifier(m), valeurs[m] ?? '']));
  return (texte ?? '')
    .replace(/\[montant\] d[’']arrhes/gi, (m) => (valeurs.montant ? m : 'les arrhes'))
    .replace(/( de| au| \()?( ?)\[([^[\]]+)\](\))?/gi, (tout, avant = '', espace, mot, apres = '') => {
      const v = connues.get(simplifier(mot));
      if (v === undefined) return tout;
      return v ? `${avant}${espace}${v}${apres}` : avant === ' (' ? '' : apres;
    })
    .trim();
}
