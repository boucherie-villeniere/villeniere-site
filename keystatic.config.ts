import { config, fields, collection, singleton } from '@keystatic/core';
import { aide, liste } from './src/keystatic/aide';
import { boutonImpression } from './src/keystatic/bouton-impression';
import { estIndispensable, MOTS_VALIDES, TEXTES_DEFAUT, type TextesEmails } from './src/lib/textes-emails';

// En local : édition directe des fichiers. En ligne : passer en mode GitHub
// en renseignant PUBLIC_KEYSTATIC_GITHUB_REPO (ex. "eulst/villeniere-site").
const githubRepo = import.meta.env.PUBLIC_KEYSTATIC_GITHUB_REPO as `${string}/${string}` | undefined;

const JOURS = [
  { label: 'Lundi', value: 'lun' },
  { label: 'Mardi', value: 'mar' },
  { label: 'Mercredi', value: 'mer' },
  { label: 'Jeudi', value: 'jeu' },
  { label: 'Vendredi', value: 'ven' },
  { label: 'Samedi', value: 'sam' },
  { label: 'Dimanche', value: 'dim' },
] as const;

// Les 14 allergènes à déclaration obligatoire (règlement INCO).
const ALLERGENES = [
  { label: 'Gluten', value: 'gluten' },
  { label: 'Crustacés', value: 'crustaces' },
  { label: 'Œufs', value: 'oeufs' },
  { label: 'Poissons', value: 'poissons' },
  { label: 'Arachides', value: 'arachides' },
  { label: 'Soja', value: 'soja' },
  { label: 'Lait', value: 'lait' },
  { label: 'Fruits à coque', value: 'fruits-a-coque' },
  { label: 'Céleri', value: 'celeri' },
  { label: 'Moutarde', value: 'moutarde' },
  { label: 'Sésame', value: 'sesame' },
  { label: 'Sulfites', value: 'sulfites' },
  { label: 'Lupin', value: 'lupin' },
  { label: 'Mollusques', value: 'mollusques' },
] as const;

const paragraphe = (label: string, description?: string) =>
  fields.text({ label, multiline: true, description: description ?? 'Laissez une ligne vide entre deux paragraphes.' });

const image = (label: string, dossier: string) =>
  fields.image({ label, directory: `public/images/${dossier}`, publicPath: `/images/${dossier}/` });

// Réglages de vente partagés par les plats et les morceaux de la boucherie.
const champsVariantes = () =>
  fields.array(
    fields.object({
      nom: fields.text({ label: 'Nom', description: 'Ex. « Demi petit », « Demi gros », « Steak 150 g »' }),
      prix: fields.number({ label: 'Prix (€)', step: 0.01, validation: { min: 0 } }),
    }),
    {
      label: 'Variantes (tailles, grammages)',
      description: 'Laissez vide s’il n’y a qu’une version. Sinon, le client choisit une variante, chacune avec son prix (le prix ci-dessus est alors ignoré).',
      itemLabel: (p) => `${p.fields.nom.value || 'Variante'}${p.fields.prix.value != null ? ` — ${p.fields.prix.value} €` : ''}`,
    },
  );
const champsMemeJour = () =>
  fields.object(
    {
      actif: fields.checkbox({ label: 'Commandable le jour même', defaultValue: false }),
      ouverture: fields.text({ label: 'Premières commandes à partir de', description: 'Ex. « 9:00 »' }),
      fin: fields.text({ label: 'Dernières commandes à', description: 'Ex. « 11:30 »' }),
      delai: fields.integer({ label: 'Délai de préparation (minutes)', description: 'Temps minimum entre la commande et le retrait.', defaultValue: 60, validation: { min: 0 } }),
    },
    { label: 'Commande le jour même', description: 'Pour les poulets rôtis par exemple. Sinon, la règle habituelle s’applique (la veille avant l’heure limite).' },
  );
const UNITES_VENTE = [
  { label: 'Pièce', value: 'piece' },
  { label: 'Part', value: 'part' },
  { label: 'Barquette', value: 'barquette' },
  { label: 'Kilo (prix indicatif)', value: 'kg' },
] as const;

// Textes des e-mails au client. Vide = la phrase n'apparaît pas, sauf les indispensables.
const texteEmail = <G extends keyof TextesEmails>(groupe: G, champ: keyof (typeof TEXTES_DEFAUT)[G] & string, label: string, description?: string, multiline = false) =>
  fields.text({
    label,
    description,
    multiline,
    defaultValue: TEXTES_DEFAUT[groupe][champ] as string,
    validation: {
      isRequired: estIndispensable(champ),
      // Phrases affichées sur le site, où rien ne remplace les crochets.
      pattern:
        champ === 'appel' || champ === 'indesirables'
          ? { regex: /^[^[\]]*$/, message: 'Pas de mot entre crochets dans cette phrase : elle est affichée sur le site.' }
          : { regex: MOTS_VALIDES, message: 'Un mot entre crochets n’est pas reconnu. Utilisables : [nom], [date], [créneau], [montant], [date limite], [téléphone], [occasion].' },
    },
  });
const champsEmail = (groupe: 'commandeArrhes' | 'commande' | 'relance' | 'validation' | 'rappel') => ({
  objet: texteEmail(groupe, 'objet', 'Objet'),
  apercu: texteEmail(groupe, 'apercu', 'Aperçu', 'La ligne affichée à côté de l’objet dans la boîte de réception.'),
  titre: texteEmail(groupe, 'titre', 'Titre'),
  texte: texteEmail(groupe, 'texte', 'Texte d’accueil', 'Une ligne vide = nouveau paragraphe.', true),
  fin: texteEmail(groupe, 'fin', 'Message de fin', undefined, true),
});

export default config({
  locale: 'fr-FR',
  storage: githubRepo ? { kind: 'github', repo: githubRepo } : { kind: 'local' },
  ui: {
    brand: { name: 'Villenière' },
    // Du plus utilisé au plus rare. Accès direct par tâche : page /gestion.
    navigation: {
      'Au quotidien': ['tempsForts', 'reglages', 'clickCollect'],
      'Click & collect de tous les jours': ['plats'],
      'Textes des pages': ['accueil', 'boucherie', 'produits'],
      'Guide des viandes': ['viandes', 'cuissons', 'morceaux'],
      'Réglages (rarement)': ['pages', 'emails', 'mentions'],
    },
  },
  singletons: {
    reglages: singleton({
      label: 'Bandeau, horaires & contact',
      path: 'src/content/reglages',
      schema: {
        annonce: fields.text({
          label: 'Bandeau d’annonce',
          description: 'Message qui défile en haut de toutes les pages (fermeture, nouveauté…). Laissez vide pour le masquer. Emoji acceptés : touche Windows + point (;) sur PC, Ctrl + Cmd + Espace sur Mac, ou copier-coller.',
        }),
        horaires: fields.array(
          fields.object({
            jour: fields.select({ label: 'Jour', options: JOURS, defaultValue: 'lun' }),
            plages: fields.text({ label: 'Horaires', description: 'Ex. « 8h30 – 13h / 15h30 – 19h30 » ou « Fermé »' }),
          }),
          { label: 'Horaires d’ouverture', description: 'Horaires de toutes les semaines. Pour une seule date (24 ou 31 décembre…) : écran « Jours & horaires de retrait », tout en haut.', itemLabel: (p) => `${p.fields.jour.value} : ${p.fields.plages.value}` },
        ),
        adresse: fields.text({ label: 'Adresse', validation: { isRequired: true } }),
        codePostal: fields.text({ label: 'Code postal', validation: { isRequired: true } }),
        ville: fields.text({ label: 'Ville', validation: { isRequired: true } }),
        telephone: fields.text({ label: 'Téléphone' }),
        email: fields.text({ label: 'E-mail de contact' }),
        instagram: fields.url({ label: 'Lien Instagram' }),
        facebook: fields.url({ label: 'Lien Facebook' }),
        googlePlaceId: fields.text({
          label: 'Fiche Google (identifiant)',
          description: 'Une fois rempli (et la clé Google configurée), le site affiche les horaires de votre fiche Google, fermetures exceptionnelles comprises : vous ne les modifiez plus qu’à un seul endroit. Les horaires ci-dessus servent alors de secours.',
        }),
      },
    }),

    accueil: singleton({
      label: 'Page d’accueil',
      path: 'src/content/accueil',
      schema: {
        titre: fields.text({ label: 'Grand titre', validation: { isRequired: true } }),
        sousTitre: fields.text({ label: 'Phrase d’accroche', multiline: true }),
        image: image('Photo principale', 'accueil'),
        engagements: fields.array(
          fields.object({
            titre: fields.text({ label: 'Titre' }),
            texte: fields.text({ label: 'Texte', multiline: true }),
          }),
          { label: 'Nos engagements (3 idéalement)', itemLabel: (p) => p.fields.titre.value },
        ),
        sections: fields.array(
          fields.object({
            titre: fields.text({ label: 'Titre' }),
            texte: paragraphe('Texte'),
            image: image('Photo', 'accueil'),
          }),
          { label: 'Blocs texte + photo', itemLabel: (p) => p.fields.titre.value },
        ),
        imageVisite: fields.image({
          label: 'Photo du bas de page (« Venez nous voir »)',
          description: 'Au format paysage. Vide : la photo de la devanture.',
          directory: 'public/images/accueil',
          publicPath: '/images/accueil/',
        }),
      },
    }),

    boucherie: singleton({
      label: 'Page « La boucherie »',
      path: 'src/content/boucherie',
      schema: {
        titre: fields.text({ label: 'Titre', validation: { isRequired: true } }),
        chapo: fields.text({ label: 'Introduction', multiline: true }),
        image: image('Photo d’en-tête', 'boucherie'),
        chapitres: fields.array(
          fields.object({
            titre: fields.text({ label: 'Titre' }),
            texte: paragraphe('Texte'),
            image: image('Photo', 'boucherie'),
          }),
          { label: 'Chapitres', itemLabel: (p) => p.fields.titre.value },
        ),
        galerie: fields.array(image('Photo', 'boucherie'), { label: 'Galerie photos' }),
      },
    }),

    produits: singleton({
      label: 'Page « Nos viandes »',
      path: 'src/content/produits',
      schema: {
        titre: fields.text({ label: 'Titre', validation: { isRequired: true } }),
        chapo: fields.text({ label: 'Introduction', multiline: true }),
        questionViande: fields.text({ label: 'Question 1 (choix de la viande)', defaultValue: 'Que voulez-vous cuisiner aujourd’hui ?' }),
        questionCuisson: fields.text({ label: 'Question 2 (choix de la cuisson)', defaultValue: 'Et comment allez-vous le cuire ?' }),
        messageFin: fields.text({
          label: 'Message sous les résultats',
          multiline: true,
          defaultValue: 'Vous hésitez ? Passez nous voir ou appelez-nous : on vous conseille et on vous prépare la pièce à la bonne taille.',
        }),
      },
    }),

    clickCollect: singleton({
      label: 'Jours & horaires de retrait',
      path: 'src/content/click-collect',
      schema: {
        aide: aide(
          'À quoi sert cet écran ?',
          liste(
            'Partagé par le click & collect et les commandes de Noël : jours, créneaux, fermetures, heure limite la veille.',
            'Seulement pour le click & collect : le nombre de jours à l’avance.',
            'Dates de retrait et date limite de Noël : dans Noël & temps forts → Noël → Commande en ligne.',
          ),
        ),
        joursSpeciaux: fields.array(
          fields.object({
            date: fields.date({ label: 'Date', validation: { isRequired: true } }),
            plages: fields.text({ label: 'Horaires d’ouverture', description: 'Ex. « 9h - 13h ». Affichés sur le site avec les horaires de la boutique.' }),
            creneaux: fields.array(fields.text({ label: 'Créneau (ex. 11h – 12h)' }), {
              label: 'Créneaux de retrait de cette date',
              description: 'Remplacent tous les autres créneaux. Aucun créneau : pas de retrait ce jour-là.',
              itemLabel: (p) => p.value,
            }),
          }),
          {
            label: 'Dates à horaires spéciaux (24 et 31 décembre…)',
            description: 'Change les horaires affichés et les créneaux de retrait pour une seule date.',
            itemLabel: (p) => `${p.fields.date.value ?? ''} : ${p.fields.plages.value}`,
          },
        ),
        fermetures: fields.array(fields.date({ label: 'Date' }), {
          label: 'Jours de fermeture exceptionnelle',
          itemLabel: (p) => p.value ?? '',
        }),
        actif: fields.checkbox({
          label: 'Commandes en ligne ouvertes',
          description: 'Décochez pour suspendre toutes les commandes, Noël compris (vacances, rupture…).',
          defaultValue: true,
        }),
        messageFerme: fields.text({
          label: 'Message quand les commandes sont suspendues',
          multiline: true,
          defaultValue: 'Les commandes en ligne sont momentanément suspendues. Appelez-nous, on s’arrange !',
        }),
        intro: fields.text({ label: 'Click & collect : texte d’introduction', multiline: true }),
        joursRetrait: fields.multiselect({ label: 'Jours de retrait possibles', options: JOURS, defaultValue: ['mar', 'mer', 'jeu', 'ven', 'sam'] }),
        creneaux: fields.array(fields.text({ label: 'Créneau (ex. 11h – 12h)' }), {
          label: 'Créneaux de retrait habituels',
          itemLabel: (p) => p.value,
        }),
        creneauxParJour: fields.array(
          fields.object({
            jour: fields.select({ label: 'Jour', options: JOURS, defaultValue: 'dim' }),
            creneaux: fields.array(fields.text({ label: 'Créneau (ex. 11h – 12h)' }), {
              label: 'Créneaux de ce jour',
              description: 'Remplacent les créneaux habituels ce jour-là. Aucun créneau : pas de retrait ce jour-là.',
              itemLabel: (p) => p.value,
            }),
          }),
          {
            label: 'Créneaux différents selon le jour',
            description: 'Facultatif. Ex. le dimanche, seulement le matin. Les jours non listés gardent les créneaux habituels.',
            itemLabel: (p) => `${p.fields.jour.value} : ${p.fields.creneaux.elements.map((c) => c.value).join(', ') || 'aucun'}`,
          },
        ),
        heureLimite: fields.integer({
          label: 'Heure limite de commande la veille',
          description: 'Ex. 18 = on peut commander jusqu’à 18h pour un retrait le lendemain.',
          defaultValue: 18,
          validation: { min: 0, max: 23 },
        }),
        joursAvance: fields.integer({
          label: 'Click & collect : commande possible jusqu’à … jours à l’avance',
          description: 'Ne concerne pas Noël, qui a ses propres dates.',
          defaultValue: 7,
          validation: { min: 1, max: 30 },
        }),
        mentionPaiement: fields.text({
          label: 'Click & collect : mention paiement',
          defaultValue: 'Le règlement se fait en boutique, au moment du retrait.',
        }),
      },
    }),

    pages: singleton({
      label: 'Pages en ligne',
      path: 'src/content/pages',
      schema: {
        aide: aide(
          'Choisir les pages visibles',
          liste('L’accueil est toujours en ligne.', 'La page d’un temps fort (Noël…) se règle dans sa propre fiche.', 'Décocher une page la retire du menu et du site, sans rien effacer.'),
        ),
        clickCollect: fields.checkbox({ label: 'Click & collect de tous les jours', description: 'Sans effet sur les commandes de Noël.', defaultValue: true }),
        infosPratiques: fields.checkbox({ label: 'Infos pratiques', defaultValue: true }),
        laBoucherie: fields.checkbox({ label: 'La boucherie', defaultValue: true }),
        nosProduits: fields.checkbox({ label: 'Nos viandes', defaultValue: true }),
      },
    }),

    emails: singleton({
      label: 'E-mails',
      path: 'src/content/emails',
      schema: {
        emailCommandes: fields.text({
          label: 'E-mail qui reçoit les commandes',
          description: 'L’adresse que la boutique consulte : elle reçoit chaque commande, les arrhes payées en ligne et le récapitulatif du matin.',
          validation: { isRequired: true },
        }),
        aide: aide(
          'Textes des e-mails envoyés au client',
          liste(
            'Les mots entre crochets sont remplacés tout seuls : [nom], [date] et [créneau] du retrait, [montant] et [date limite] des arrhes, [téléphone] de la boutique, [occasion] (ex. Noël).',
            'La date de retrait, l’adresse et le détail de la commande sont ajoutés automatiquement.',
            'Une phrase laissée vide n’apparaît pas dans l’e-mail.',
          ),
        ),
        commandeArrhes: fields.object(champsEmail('commandeArrhes'), {
          label: '1. Commande reçue, arrhes à régler',
          description: 'Dès la commande (Noël). La demande d’arrhes vient juste après le texte d’accueil.',
        }),
        arrhes: fields.object(
          {
            demande: texteEmail('arrhes', 'demande', 'Demande d’arrhes', 'Gardez [montant] et [date limite] : ils sont calculés pour chaque commande.', true),
            enLigne: texteEmail('arrhes', 'enLigne', 'Si le client peut payer en ligne', undefined, true),
            enBoutique: texteEmail('arrhes', 'enBoutique', 'Si le paiement en ligne n’est pas proposé', undefined, true),
            solde: texteEmail('arrhes', 'solde', 'S’il reste un solde à payer'),
            bouton: texteEmail('arrhes', 'bouton', 'Bouton de paiement'),
            dejaPaye: texteEmail('arrhes', 'dejaPaye', 'Sous le bouton', 'Seulement dans l’e-mail 1, qui part avant le paiement.', true),
          },
          { label: 'Demande d’arrhes', description: 'Dans les e-mails 1 et 2.' },
        ),
        relance: fields.object(champsEmail('relance'), {
          label: '2. Relance : arrhes pas encore reçues',
          description: '2 jours après la commande, puis 3 jours et 1 jour avant la limite.',
        }),
        validation: fields.object(champsEmail('validation'), { label: '3. Arrhes reçues, commande validée', description: 'Dès que les arrhes sont reçues, en ligne ou en boutique.' }),
        rappel: fields.object(
          { ...champsEmail('rappel'), arrhes: texteEmail('rappel', 'arrhes', 'Si des arrhes ont été versées') },
          { label: '4. Rappel du retrait', description: 'Une heure avant le créneau.' },
        ),
        commande: fields.object(champsEmail('commande'), { label: '5. Commande reçue, sans arrhes', description: 'Pour le click & collect de tous les jours.' }),
        commun: fields.object(
          {
            bonjour: texteEmail('commun', 'bonjour', 'Salutation'),
            appel: texteEmail('commun', 'appel', 'Produits au poids : annonce de l’appel', 'Affichée aussi sur le site pendant la commande : n’y mettez pas de mot entre crochets.', true),
            pesee: texteEmail('commun', 'pesee', 'Produits au poids : note sous le total'),
            indesirables: texteEmail('commun', 'indesirables', 'Sur le site : e-mail à surveiller', 'Affichée à la fin de la commande et sur la page de paiement des arrhes, pas dans les e-mails.', true),
          },
          { label: 'Phrases communes' },
        ),
      },
    }),

    mentions: singleton({
      label: 'Mentions légales',
      path: 'src/content/mentions',
      schema: {
        raisonSociale: fields.text({ label: 'Raison sociale', description: 'Nom officiel de l’entreprise, tel qu’il figure sur l’extrait Kbis.' }),
        formeJuridique: fields.text({ label: 'Forme juridique et capital', description: 'Ex. « SARL au capital de 5 000 € » ou « Entreprise individuelle ».' }),
        siege: fields.text({ label: 'Adresse du siège', description: 'Seulement si elle est différente de la boutique.' }),
        siret: fields.text({ label: 'SIRET' }),
        rcs: fields.text({ label: 'Immatriculation', description: 'Ex. « RCS Bobigny 123 456 789 ».' }),
        tva: fields.text({ label: 'Numéro de TVA intracommunautaire', description: 'Commence par FR.' }),
        responsable: fields.text({ label: 'Responsable de la publication', description: 'Prénom et nom.' }),
        mediateur: fields.text({ label: 'Médiateur de la consommation', description: 'Texte complet fourni par le médiateur, avec ses coordonnées. Affiché tel quel.', multiline: true }),
        hebergeur: fields.text({ label: 'Hébergeur', defaultValue: 'Cloudflare, Inc. — 101 Townsend Street, San Francisco, CA 94107, USA' }),
      },
    }),
  },

  collections: {
    viandes: collection({
      label: 'Viandes',
      path: 'src/content/viandes/*',
      slugField: 'nom',
      columns: ['nom', 'ordre'],
      schema: {
        nom: fields.slug({ name: { label: 'Nom (ex. Bœuf)', validation: { isRequired: true } } }),
        provenance: fields.text({ label: 'Provenance / éleveur' }),
        description: fields.text({ label: 'Présentation', multiline: true }),
        image: image('Photo', 'viandes'),
        ordre: fields.integer({ label: 'Ordre d’affichage', defaultValue: 10 }),
      },
    }),

    cuissons: collection({
      label: 'Cuissons',
      path: 'src/content/cuissons/*',
      slugField: 'nom',
      columns: ['nom', 'ordre'],
      schema: {
        nom: fields.slug({ name: { label: 'Nom (ex. À griller)', validation: { isRequired: true } } }),
        description: fields.text({ label: 'Petite phrase', description: 'Ex. « Barbecue, plancha ou poêle bien chaude »' }),
        pictogramme: fields.select({
          label: 'Pictogramme',
          options: [
            { label: 'Flamme (griller)', value: 'flamme' },
            { label: 'Cocotte (mijoter)', value: 'cocotte' },
            { label: 'Four (rôtir)', value: 'four' },
            { label: 'Poêle', value: 'poele' },
            { label: 'Couteau (cru, tartare)', value: 'couteau' },
          ],
          defaultValue: 'flamme',
        }),
        ordre: fields.integer({ label: 'Ordre d’affichage', defaultValue: 10 }),
      },
    }),

    morceaux: collection({
      label: 'Morceaux',
      path: 'src/content/morceaux/*',
      slugField: 'nom',
      columns: ['nom', 'viande'],
      schema: {
        nom: fields.slug({ name: { label: 'Nom du morceau', validation: { isRequired: true } } }),
        viande: fields.relationship({ label: 'Viande', collection: 'viandes', validation: { isRequired: true } }),
        cuissons: fields.multiRelationship({ label: 'Cuissons conseillées', collection: 'cuissons', validation: { length: { min: 1 } } }),
        description: fields.text({ label: 'Description', multiline: true }),
        conseil: fields.text({ label: 'Le conseil du boucher', multiline: true }),
        temps: fields.text({ label: 'Temps de cuisson', description: 'Ex. « 3 à 4 min par face », « 2 h 30 à feu doux »' }),
        personnes: fields.text({ label: 'Pour combien ?', description: 'Ex. « 2 personnes », « 150 à 200 g par personne »' }),
        image: image('Photo', 'morceaux'),
        surCommande: fields.checkbox({ label: 'Sur commande uniquement', defaultValue: false }),
        actif: fields.checkbox({ label: 'Afficher sur le site', defaultValue: true }),
        ordre: fields.integer({ label: 'Ordre d’affichage', defaultValue: 10 }),
        vente: fields.object(
          {
            actif: fields.checkbox({ label: 'Commandable en click & collect', defaultValue: false }),
            prix: fields.number({ label: 'Prix (€)', step: 0.01, validation: { min: 0 } }),
            unite: fields.select({ label: 'Prix par', options: UNITES_VENTE, defaultValue: 'piece' }),
            precision: fields.text({ label: 'Précision', description: 'Ex. « env. 250 g ». Vide : on reprend « Pour combien ? ».' }),
            variantes: champsVariantes(),
            jours: fields.multiselect({ label: 'Jours où il est disponible', description: 'Ne rien cocher = tous les jours de retrait.', options: JOURS }),
            quantiteMax: fields.integer({ label: 'Quantité max par commande', defaultValue: 6, validation: { min: 1 } }),
            memeJour: champsMemeJour(),
          },
          { label: 'Vente en click & collect', description: 'La même fiche apparaît alors dans le formulaire de commande, rangée avec sa viande.' },
        ),
      },
    }),

    tempsForts: collection({
      label: 'Noël & temps forts',
      path: 'src/content/temps-forts/*',
      slugField: 'nom',
      columns: ['nom', 'debut', 'fin'],
      schema: {
        nom: fields.slug({
          name: { label: 'Nom (ex. Noël)', validation: { isRequired: true } },
          slug: { label: 'Adresse de la page', description: 'Ex. « noel » donne boucherie-villeniere.fr/noel' },
        }),
        aide: aide(
          'Où modifier quoi ?',
          liste(
            'Dates, arrhes, message « commandes closes » : Carte / menu → Commande en ligne.',
            'Un prix ou un produit : Carte / menu → Rubriques → la rubrique → le produit.',
            'Les farces et leurs prix : Carte / menu → Farces proposées.',
            'Le menu papier : bouton juste après la carte.',
          ),
        ),
        actif: fields.checkbox({
          label: 'Activé',
          description: 'Décochez pour tout masquer, quelles que soient les dates.',
          defaultValue: true,
        }),
        debut: fields.date({ label: 'Visible à partir du', description: 'Laissez vide pour afficher dès maintenant.' }),
        fin: fields.date({ label: 'Visible jusqu’au (inclus)', description: 'Laissez vide pour ne pas fixer de fin.' }),
        carte: fields.object(
          {
            commande: fields.object(
              {
                actif: fields.checkbox({ label: 'Commande en ligne de cette carte', defaultValue: false }),
                dateLimite: fields.date({ label: 'Dernier jour pour commander', description: 'Laissez vide : pas de date limite (hors heure limite habituelle).' }),
                retraitDu: fields.date({ label: 'Retrait possible à partir du' }),
                retraitAu: fields.date({ label: 'Retrait possible jusqu’au (inclus)' }),
                montantArrhes: fields.number({ label: 'Montant des arrhes (€)', description: 'Repris dans le planning et le SMS préparé. Pensez à le garder cohérent avec la mention ci-dessous.', step: 1, validation: { min: 1 } }),
                modalitesArrhes: fields.text({
                  label: 'Comment payer les arrhes',
                  description: 'Ajouté au SMS préparé depuis le planning. Ex. « Par Wero au 06… ou en boutique ».',
                  multiline: true,
                }),
                mentionArrhes: fields.text({
                  label: 'Mention sur les arrhes',
                  description: 'Affichée sur la carte, dans la commande, la confirmation, les e-mails et le menu imprimé. Remplace la mention de paiement habituelle. Vide : pas d’arrhes.',
                  multiline: true,
                }),
                message: fields.text({
                  label: 'Message quand les commandes sont ouvertes',
                  description: 'Au-dessus de la carte. Le premier « + » du texte s’affiche comme le bouton.',
                  multiline: true,
                  defaultValue: 'Commandez en ligne, retirez en boutique : le règlement se fait au retrait.',
                }),
                messageClos: fields.text({
                  label: 'Message quand les commandes sont closes',
                  description: 'S’affiche tout seul après le dernier jour pour commander. Vide : aucun message.',
                  multiline: true,
                }),
              },
              {
                label: 'Commande en ligne',
                description: 'Jours et créneaux de retrait : ceux du click & collect habituel, limités aux dates ci-dessous.',
              },
            ),
            titre: fields.text({ label: 'Titre de la carte', description: 'En couverture du menu imprimé, ex. « Passez vos commandes pour les fêtes ! »' }),
            rubriques: fields.array(
              fields.object({
                titre: fields.text({ label: 'Titre de la rubrique', description: 'Ex. Foie gras, Volailles festives, Bœuf…' }),
                intro: fields.text({ label: 'Texte d’introduction', multiline: true }),
                encadres: fields.array(
                  fields.object({
                    illustration: fields.select({
                      label: 'Dessin',
                      options: [
                        { label: 'Rôti en melon', value: 'melon' },
                        { label: 'Rôti allongé', value: 'roti-allonge' },
                        { label: 'Volaille rôtie', value: 'volaille' },
                        { label: 'Aucun', value: 'aucun' },
                      ],
                      defaultValue: 'aucun',
                    }),
                    titre: fields.text({ label: 'Titre' }),
                    texte: fields.text({ label: 'Texte', multiline: true }),
                  }),
                  { label: 'Encadrés illustrés (ex. Melon / Rôti allongé)', itemLabel: (p) => p.fields.titre.value || 'Encadré' },
                ),
                colonnes: fields.array(fields.text({ label: 'Nom de la variante' }), {
                  label: 'Variantes en colonnes (optionnel)',
                  description: 'Ex. les farces : « pommes caramélisées et châtaignes », « morilles et crème »… Chaque produit aura alors un prix par variante.',
                  itemLabel: (p) => p.value,
                }),
                produits: fields.array(
                  fields.object({
                    nom: fields.text({ label: 'Nom', validation: { isRequired: true }, description: 'Sans prix ni précision, la ligne devient un intertitre (ex. « Accompagnements »).' }),
                    detail: fields.text({ label: 'Précision', description: 'Ex. « 4 à 6 pers. », « lobe d’environ 500 g ».' }),
                    prix: fields.number({ label: 'Prix', step: 0.01 }),
                    unite: fields.select({
                      label: 'Unité',
                      options: [
                        { label: '€/kg', value: 'kg' },
                        { label: '€', value: 'piece' },
                        { label: '€ la pièce', value: 'la-piece' },
                        { label: '€/pers.', value: 'pers' },
                      ],
                      defaultValue: 'kg',
                    }),
                    prixVariantes: fields.array(fields.number({ label: 'Prix', step: 0.01 }), {
                      label: 'Prix par variante (dans l’ordre des colonnes)',
                      itemLabel: (p) => String(p.value ?? ''),
                    }),
                    commandable: fields.checkbox({ label: 'Commandable en ligne', defaultValue: true }),
                    saisie: fields.select({
                      label: 'Produit au kilo : que demander au client ?',
                      options: [
                        { label: 'Le nombre de personnes (conseillé)', value: 'personnes' },
                        { label: 'Le poids exact, en kilos', value: 'poids' },
                        { label: 'Un simple nombre de pièces', value: 'piece' },
                      ],
                      defaultValue: 'personnes',
                    }),
                    personnesMin: fields.integer({ label: 'Nombre de personnes : minimum', description: 'Vide : 1.', validation: { min: 1, max: 40 } }),
                    personnesMax: fields.integer({ label: 'Nombre de personnes : maximum', description: 'Vide : 20.', validation: { min: 1, max: 40 } }),
                    poids: fields.number({
                      label: 'Poids pour estimer le prix (kg)',
                      description: 'Par personne si l’on demande le nombre de personnes (ex. 0,2 pour 200 g) : le site calcule le poids et le montant estimés. Ou poids d’une pièce si l’on compte en pièces (ex. 0,5). Vide : le client voit « prix à la pesée », sans montant.',
                      step: 0.05,
                    }),
                    choix: fields.array(fields.text({ label: 'Option' }), {
                      label: 'Choix à proposer au client',
                      description: 'Ex. « Nature », « Aux épices ». Le client en choisit un avant d’ajouter le produit, même prix. Laissez vide s’il n’y a rien à choisir.',
                      itemLabel: (p) => p.value || 'Option',
                    }),
                    farce: fields.checkbox({ label: 'Proposer le choix de la farce', description: 'Volailles entières. Les farces se règlent plus bas : « Farces proposées ».', defaultValue: false }),
                    accompagnement: fields.checkbox({
                      label: 'Accompagnement offert avec le plat (ex. sauce)',
                      description: 'Seulement si aucun prix n’est indiqué. Le client l’ajoute avec le + puis précise, plat par plat, avec ou sans.',
                      defaultValue: false,
                    }),
                    avecSauce: fields.checkbox({ label: 'Ce plat peut être servi avec l’accompagnement', defaultValue: false }),
                    allergenes: fields.multiselect({ label: 'Allergènes', options: ALLERGENES }),
                    quantiteMax: fields.integer({ label: 'Quantité maximum par commande', defaultValue: 10, validation: { min: 1, max: 99 } }),
                  }),
                  {
                    label: 'Produits',
                    itemLabel: (p) => `${p.fields.nom.value}${p.fields.prix.value != null ? ` — ${p.fields.prix.value} €` : ''}`,
                  },
                ),
                note: fields.text({ label: 'Note en bas de rubrique', multiline: true }),
                nouvellePage: fields.checkbox({ label: 'Commencer une nouvelle page (menu imprimé)', defaultValue: false }),
              }),
              { label: 'Rubriques', itemLabel: (p) => p.fields.titre.value || 'Rubrique' },
            ),
            farces: fields.array(
              fields.object({
                nom: fields.text({ label: 'Nom de la farce', validation: { isRequired: true } }),
                prixKg: fields.number({ label: 'Prix au kilo (€/kg)', description: 'Vide : aucun montant n’est annoncé au client.', step: 0.01 }),
              }),
              { label: 'Farces proposées sur les volailles entières', itemLabel: (p) => p.fields.nom.value },
            ),
            farceGrammes: fields.integer({
              label: 'Quantité de farce par volaille (g)',
              description: 'Sert à calculer le prix de la farce par volaille : prix au kilo × cette quantité.',
              defaultValue: 500,
              validation: { min: 50, max: 3000 },
            }),
            mentionAllergenes: fields.text({
              label: 'Mention sur les allergènes',
              defaultValue: 'Allergènes : liste complète disponible sur demande en boutique.',
            }),
            piedDeCarte: fields.text({ label: 'Mot de la fin', multiline: true, description: 'Ex. la sélection de vins.' }),
            lienQR: fields.text({
              label: 'Lien du QR code (menu imprimé)',
              description: 'Laissez vide : la carte commandable de ce temps fort, sinon la page de commande du site.',
            }),
          },
          {
            label: 'Carte / menu',
            description: 'Affichée sur la page du temps fort. Le menu à imprimer (PDF) s’ouvre avec le bouton juste en dessous.',
          },
        ),
        imprimer: boutonImpression(),
        affichage: fields.select({
          label: 'Où l’afficher ?',
          options: [
            { label: 'Popup à l’ouverture du site + bloc sur l’accueil', value: 'les-deux' },
            { label: 'Popup à l’ouverture du site', value: 'popup' },
            { label: 'Bloc sur l’accueil', value: 'accueil' },
            { label: 'Seulement sa page (lien à partager)', value: 'page' },
          ],
          defaultValue: 'les-deux',
        }),
        decor: fields.select({
          label: 'Décor',
          options: [
            { label: 'Flocons (Noël)', value: 'flocons' },
            { label: 'Citrouilles (Halloween)', value: 'citrouilles' },
            { label: 'Couronne (Galette des rois)', value: 'couronne' },
            { label: 'Étoiles', value: 'etoiles' },
            { label: 'Aucun', value: 'aucun' },
          ],
          defaultValue: 'etoiles',
        }),
        surtitre: fields.text({ label: 'Surtitre', description: 'Petite ligne au-dessus du titre, ex. « Noël 2026 ».' }),
        titre: fields.text({ label: 'Titre', validation: { isRequired: true } }),
        accroche: fields.text({
          label: 'Accroche',
          description: 'Deux ou trois lignes, reprises dans la popup et le bloc de l’accueil.',
          multiline: true,
        }),
        image: image('Image d’illustration', 'temps-forts'),
        texte: paragraphe('Texte de la page'),
        bouton: fields.object(
          {
            texte: fields.text({ label: 'Texte du bouton', defaultValue: 'Découvrir' }),
            lien: fields.text({
              label: 'Lien du bouton',
              description: 'Laissez vide pour ouvrir la page du temps fort. Ex. « /commander » pour la page de commande.',
            }),
          },
          { label: 'Bouton' },
        ),
        ordre: fields.integer({ label: 'Priorité', description: 'Si deux temps forts se chevauchent, le plus petit nombre passe devant.', defaultValue: 10 }),
      },
    }),

    plats: collection({
      label: 'Rôtisserie & plats à commander',
      path: 'src/content/plats/*',
      slugField: 'nom',
      columns: ['nom', 'prix'],
      schema: {
        nom: fields.slug({ name: { label: 'Nom du plat', validation: { isRequired: true } } }),
        actif: fields.checkbox({ label: 'Disponible à la commande', defaultValue: true }),
        rubrique: fields.text({ label: 'Rubrique', description: 'Les produits sont rangés par rubrique dans le formulaire. Ex. « Rôtisserie », « Traiteur ». Vide : « Rôtisserie & plats ».' }),
        description: fields.text({ label: 'Description courte', multiline: true }),
        prix: fields.number({ label: 'Prix (€)', step: 0.01, validation: { isRequired: true, min: 0 } }),
        unite: fields.select({ label: 'Prix par', options: UNITES_VENTE, defaultValue: 'piece' }),
        precision: fields.text({ label: 'Précision', description: 'Ex. « pour 4 personnes », « env. 1,4 kg »' }),
        variantes: champsVariantes(),
        image: image('Photo', 'plats'),
        jours: fields.multiselect({
          label: 'Jours où ce plat est disponible',
          description: 'Ne rien cocher = tous les jours de retrait.',
          options: JOURS,
        }),
        quantiteMax: fields.integer({ label: 'Quantité max par commande', defaultValue: 6, validation: { min: 1 } }),
        memeJour: champsMemeJour(),
        allergenes: fields.multiselect({ label: 'Allergènes', options: ALLERGENES }),
        ordre: fields.integer({ label: 'Ordre d’affichage', defaultValue: 10 }),
      },
    }),
  },
});
