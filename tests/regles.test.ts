// Règles de dates et de montants : `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ajouterJours, arrhesPayablesEnLigne, creneauxDuJour, emailValide, plafonnerArrhes } from '../src/lib/commande';
import { ligneDepuisSlug, produitsCommandables } from '../src/lib/evenement';
import type { TempsFort } from '../src/lib/data';
import { completerTextes, MOTS_VALIDES, remplir, TEXTES_DEFAUT } from '../src/lib/textes-emails';
import { soignerTextes, typographier } from '../src/lib/typographie';
import { chercher } from '../src/lib/recherche';
import { limiteArrhes, rappelDu, relanceDue } from '../src/lib/echeances';

/** Jours où le client est relancé, si chaque relance part bien. */
function relances(creeLe: string, retrait: string, limiteTempsFort: string) {
  const limite = limiteArrhes(creeLe, retrait, limiteTempsFort);
  const jours: string[] = [];
  for (let j = creeLe; j <= retrait; j = ajouterJours(j, 1)) {
    if (relanceDue({ creeLe, derniere: jours.at(-1) ?? null, limite, aujourdhui: j })) jours.push(j);
  }
  return jours;
}

test('relances : deux jours après, puis trois jours et un jour avant la limite', () => {
  assert.deepEqual(relances('2026-12-07', '2026-12-24', '2026-12-20'), ['2026-12-09', '2026-12-17', '2026-12-19']);
});

test('relances : commande tardive, une seule relance et jamais après la limite', () => {
  assert.deepEqual(relances('2026-12-19', '2026-12-24', '2026-12-20'), ['2026-12-20']);
  const derniers = relances('2026-12-20', '2026-12-24', '2026-12-20');
  assert.ok(derniers.length >= 1 && derniers.every((j) => j > '2026-12-20' && j < '2026-12-24'));
});

test('limite des arrhes : toujours avant le retrait', () => {
  assert.equal(limiteArrhes('2026-12-07', '2026-12-24', '2026-12-20'), '2026-12-20');
  assert.equal(limiteArrhes('2026-12-07', '2026-12-18', '2026-12-20'), '2026-12-17');
  assert.equal(limiteArrhes('2026-12-20', '2026-12-24', '2026-12-20'), '2026-12-23');
});

test('rappel : dans l’heure qui précède le créneau, heure de Paris', () => {
  const c = { date: '2026-12-24', creneau: '11h – 12h', creeLe: '2026-12-10T10:00:00Z' };
  const a = (heureUtc: string) => rappelDu(c, new Date(`2026-12-24T${heureUtc}:00Z`));
  assert.equal(a('08:45'), false);
  assert.equal(a('09:00'), true);
  assert.equal(a('09:45'), true);
  assert.equal(a('10:00'), false);
  assert.equal(rappelDu(c, new Date('2026-12-23T09:00:00Z')), false);
});

test('rappel : pas pour une commande passée dans l’heure', () => {
  assert.equal(rappelDu({ date: '2026-12-24', creneau: '11h – 12h', creeLe: '2026-12-24T09:05:00Z' }, new Date('2026-12-24T09:15:00Z')), false);
});

test('arrhes : jamais plus que la commande quand le prix est ferme', () => {
  assert.equal(plafonnerArrhes(30, [{ total: 12.5 }]), 12.5);
  assert.equal(plafonnerArrhes(30, [{ total: 80 }]), 30);
  assert.equal(plafonnerArrhes(30, [{ total: 0, aLaPesee: true }]), 30);
});

test('en ligne : les arrhes seulement, jamais la commande entière', () => {
  assert.equal(arrhesPayablesEnLigne(30, [{ total: 55.8 }]), true);
  assert.equal(arrhesPayablesEnLigne(27.9, [{ total: 27.9 }]), false);
  assert.equal(arrhesPayablesEnLigne(30, [{ total: 12 }]), false);
  assert.equal(arrhesPayablesEnLigne(30, [{ total: 0, sansEstimation: true }]), true);
});

test('créneaux : la date spéciale passe avant le jour de la semaine', () => {
  const r = { creneaux: ['a', 'b'], creneauxParJour: [{ jour: 'jeu' as const, creneaux: ['c'] }], joursSpeciaux: [{ date: '2026-12-24', creneaux: ['d'] }] };
  assert.deepEqual(creneauxDuJour(r, '2026-12-24'), ['d']);
  assert.deepEqual(creneauxDuJour(r, '2026-12-17'), ['c']);
  assert.deepEqual(creneauxDuJour(r, '2026-12-23'), ['a', 'b']);
});

test('produit au kilo : le nombre de personnes donne le poids et le montant', () => {
  const t = { carte: { rubriques: [{ produits: [{ nom: 'Côte de bœuf', prix: 40.9, unite: 'kg', saisie: 'personnes', poids: 0.4 }] }] } } as unknown as TempsFort;
  const produits = produitsCommandables(t);
  const l = ligneDepuisSlug(produits, [], 'cote-de-boeuf|p4');
  assert.equal(l?.nom, 'Côte de bœuf — 4 pers., environ 1,6 kg');
  assert.equal(l?.prix, 65.44);
  for (const s of ['|p0', '|p21', '|p1.5', '|k2', '']) assert.equal(ligneDepuisSlug(produits, [], `cote-de-boeuf${s}`), null);
});

test('textes des e-mails : mots entre crochets', () => {
  const v = { nom: 'Marie [montant]', montant: '30 €', 'date limite': 'dimanche 20 décembre', téléphone: '01 02' };
  assert.equal(remplir('Bonjour [nom],', v), 'Bonjour Marie [montant],');
  assert.equal(remplir('[Montant] avant le [DATE LIMITE], au [telephone]', v), '30 € avant le dimanche 20 décembre, au 01 02');
  assert.equal(remplir(TEXTES_DEFAUT.arrhes.demande, v), 'Pour valider votre commande, il reste à régler 30 € d’arrhes, au plus tard le dimanche 20 décembre.');
  assert.equal(remplir(TEXTES_DEFAUT.rappel.arrhes, v), 'Vos arrhes (30 €) seront déduites du total.');
  // Donnée absente : la phrase reste correcte.
  assert.equal(remplir(TEXTES_DEFAUT.arrhes.demande, { 'date limite': 'lundi' }), 'Pour valider votre commande, il reste à régler les arrhes, au plus tard le lundi.');
  assert.equal(remplir(TEXTES_DEFAUT.validation.texte, {}), 'Nous avons bien reçu vos arrhes. Elles seront déduites du total au retrait.');
  assert.equal(remplir(TEXTES_DEFAUT.relance.fin, {}), 'Vous avez déjà réglé, ou vous souhaitez annuler ? Appelez-nous.');
  assert.ok(Object.values(TEXTES_DEFAUT).flatMap((g) => Object.values(g)).every((t) => MOTS_VALIDES.test(t)));
  assert.ok(!MOTS_VALIDES.test('Bonjour [prénom]') && !MOTS_VALIDES.test('Bonjour [nom'));
});

test('textes des e-mails : vide = masqué, sauf les indispensables', () => {
  const t = completerTextes({ relance: { objet: '', texte: 'Coucou' } });
  assert.deepEqual([t.relance.objet, t.relance.texte, t.relance.fin], [TEXTES_DEFAUT.relance.objet, 'Coucou', '']);
  assert.equal(t.arrhes.bouton, TEXTES_DEFAUT.arrhes.bouton);
});

test('adresse e-mail', () => {
  assert.ok(emailValide(' nom@exemple.fr '));
  for (const e of ['nom@exemple', 'nom exemple@a.fr', '@a.fr', 'a@b.fr, c@d.fr']) assert.equal(emailValide(e), false);
});

test('recherche : nom, téléphone ou numéro de commande', () => {
  const base = [
    { numero: 1001, nom: 'Hélène Dupont-Martin', telephone: '06 12 34 56 78', email: 'helene@exemple.fr' },
    { numero: 1002, nom: 'Nadia Benali', telephone: '+33 7 98 10 01 22', email: null },
    { numero: null, nom: 'Nguyen', telephone: '0033612000000', email: null },
  ];
  const noms = (q: string) => chercher(base, q).map((c) => c.nom.split(' ')[0]);
  for (const q of ['helene', 'DUPONT', 'martin hélène', 'helene@exemple', '0612345678', '+33 6 12 34', '06.12.34.56.78', '5678']) assert.deepEqual(noms(q), ['Hélène'], q);
  for (const q of ['1002', 'n° 1002', 'n°1002', 'N 1002', '#1002', 'Commande n° 1002', 'n', 'na', '07 98']) assert.ok(noms(q).includes('Nadia'), q);
  // Le numéro exact passe avant un téléphone qui contient les mêmes chiffres.
  assert.deepEqual(noms('1001'), ['Hélène', 'Nadia']);
  assert.deepEqual(noms('nguyen'), ['Nguyen']);
  for (const q of ['', '  ', 'n°', '12', '°', 'zzz', '%']) assert.deepEqual(noms(q), [], q);
});

test('typographie : espaces insécables dans les textes, jamais dans les noms ni les adresses web', () => {
  const t = (s: string) => typographier(s).replaceAll('\u00a0', '~');
  assert.equal(t("C'est fait! Une question ? Le 20 décembre : 30 € au 01 41 71 88 02"), 'C’est fait~! Une question~? Le 20~décembre~: 30~€ au 01~41~71~88~02');
  assert.equal(t('pâtés, boudin,... « miam »'), 'pâtés, boudin… «~miam~»');
  assert.equal(t('https://www.cm2c.net/a.php?b=1\n9h - 13h'), 'https://www.cm2c.net/a.php?b=1\n9h - 13h');
  assert.deepEqual(soignerTextes({ nom: 'Ballotin de 150 g', creneaux: ['9h – 11h'], prix: 3, rien: null }), { nom: 'Ballotin de 150 g', creneaux: ['9h – 11h'], prix: 3, rien: null });
});

test('produit avec un choix : nature ou aux épices, obligatoire', () => {
  const t = { slug: 'noel', nom: 'Noël', carte: { rubriques: [{ titre: 'Foie gras', produits: [{ nom: 'Ballotin de 300 g', prix: 49.9, unite: 'piece', choix: ['Nature', 'Aux épices'] }] }] } } as unknown as TempsFort;
  const produits = produitsCommandables(t);
  assert.equal(ligneDepuisSlug(produits, [], 'ballotin-de-300-g|c1')?.nom, 'Ballotin de 300 g — aux épices');
  assert.equal(ligneDepuisSlug(produits, [], 'ballotin-de-300-g|c1')?.prix, 49.9);
  for (const s of ['', '|c2', '|c-1']) assert.equal(ligneDepuisSlug(produits, [], `ballotin-de-300-g${s}`), null);
});
