// Règles de dates et de montants : `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ajouterJours, arrhesPayablesEnLigne, creneauxDuJour, emailValide, plafonnerArrhes } from '../src/lib/commande';
import { ligneDepuisSlug, produitsCommandables } from '../src/lib/evenement';
import type { TempsFort } from '../src/lib/data';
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

test('adresse e-mail', () => {
  assert.ok(emailValide(' nom@exemple.fr '));
  for (const e of ['nom@exemple', 'nom exemple@a.fr', '@a.fr', 'a@b.fr, c@d.fr']) assert.equal(emailValide(e), false);
});
