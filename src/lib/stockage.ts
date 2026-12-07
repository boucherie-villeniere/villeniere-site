// Enregistrement des commandes dans Cloudflare D1 (base SQLite, offre gratuite).
// La table est créée au premier usage : pas de migration à lancer à la main.

import type { LigneValidee } from './commande';

export type Statut = 'a-preparer' | 'prete' | 'retiree' | 'annulee';

export const STATUTS: Record<Statut, string> = {
  'a-preparer': 'À préparer',
  prete: 'Prête',
  retiree: 'Retirée',
  annulee: 'Annulée',
};

export interface CommandeEnregistree {
  id: string;
  /** Numéro court donné au client et à la boutique (1001, 1002…). */
  numero: number | null;
  creeLe: string;
  date: string;
  creneau: string;
  nom: string;
  telephone: string;
  email: string | null;
  remarque: string | null;
  lignes: LigneValidee[];
  total: number;
  statut: Statut;
  /** Nom du temps fort (ex. « Noël ») si la commande vient de sa carte. */
  evenement: string | null;
  arrhesRecues: boolean;
  /** Commande déjà saisie dans le logiciel de caisse. */
  apitic: boolean;
  /** Le client veut être prévenu par SMS. */
  sms: boolean;
  /** Date d'envoi du SMS automatique « commande prête ». */
  smsEnvoyeLe: string | null;
  /** Montant des arrhes demandé à la commande ; null : pas d'arrhes, ou commande antérieure à ce suivi. */
  arrhes: number | null;
  /** Arrhes payées en ligne (Stripe) : montant et référence du paiement. */
  payeEnLigne: number | null;
  paiementRef: string | null;
  sessionStripe: string | null;
  relances: number;
  /** Jour (AAAA-MM-JJ) de la dernière relance. */
  relanceLe: string | null;
  rappelEnvoyeLe: string | null;
  /** Dernier e-mail au client : « envoye » ou le motif de l'échec. */
  emailStatut: string | null;
  /** Paiement à vérifier (double, ou sur une commande annulée), jusqu'à ce que la boutique le classe. */
  paiementAlerte: string | null;
  /** Quantités au poids confirmées au téléphone : null tant que le client n'a pas été appelé, sinon la note prise (parfois vide). */
  quantitesConfirmees: string | null;
}

interface Ligne {
  id: string;
  numero: number | null;
  cree_le: string;
  date: string;
  creneau: string;
  nom: string;
  telephone: string;
  email: string | null;
  remarque: string | null;
  lignes: string;
  total: number;
  statut: Statut;
  evenement: string | null;
  arrhes_recues: number | null;
  apitic: number | null;
  sms: number | null;
  sms_envoye: string | null;
  arrhes: number | null;
  paye_en_ligne: number | null;
  paiement_ref: string | null;
  session_stripe: string | null;
  relances: number | null;
  relance_le: string | null;
  rappel_envoye: string | null;
  email_statut: string | null;
  paiement_alerte: string | null;
  quantites_confirmees: string | null;
}

/** Colonnes ajoutées après la première version : créées si elles manquent. */
const COLONNES: Record<string, string> = {
  evenement: 'TEXT',
  arrhes_recues: 'INTEGER DEFAULT 0',
  apitic: 'INTEGER DEFAULT 0',
  sms: 'INTEGER DEFAULT 0',
  sms_envoye: 'TEXT',
  arrhes: 'REAL',
  paye_en_ligne: 'REAL',
  paiement_ref: 'TEXT',
  session_stripe: 'TEXT',
  validation_envoyee: 'TEXT',
  relances: 'INTEGER DEFAULT 0',
  relance_le: 'TEXT',
  rappel_envoye: 'TEXT',
  email_statut: 'TEXT',
  paiement_alerte: 'TEXT',
  quantites_confirmees: 'TEXT',
  numero: 'INTEGER',
};

async function ajouterColonnes(db: D1Database) {
  const lire = async () => new Set((await db.prepare('PRAGMA table_info(commandes)').all<{ name: string }>()).results.map((c) => c.name));
  const presentes = await lire();
  for (const [nom, type] of Object.entries(COLONNES)) {
    if (presentes.has(nom)) continue;
    try {
      const ajout = db.prepare(`ALTER TABLE commandes ADD COLUMN ${nom} ${type}`);
      // Les commandes déjà reçues sont numérotées dans le même temps, par ordre d'arrivée.
      if (nom === 'numero') await db.batch([ajout, db.prepare('UPDATE commandes SET numero = 1000 + (SELECT COUNT(*) FROM commandes AS a WHERE (a.cree_le, a.id) <= (commandes.cree_le, commandes.id))')]);
      else await ajout.run();
    } catch (e) {
      // Deux visites simultanées juste après une mise en ligne : l'autre vient peut-être de l'ajouter.
      if (!(await lire()).has(nom)) throw e;
    }
  }
}

let tablePrete: Promise<unknown> | undefined;

function preparer(db: D1Database) {
  tablePrete ??= db
    .batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS commandes (
        id TEXT PRIMARY KEY,
        cree_le TEXT NOT NULL,
        date TEXT NOT NULL,
        creneau TEXT NOT NULL,
        nom TEXT NOT NULL,
        telephone TEXT NOT NULL,
        email TEXT,
        remarque TEXT,
        lignes TEXT NOT NULL,
        total REAL NOT NULL,
        statut TEXT NOT NULL DEFAULT 'a-preparer'
      )`),
      db.prepare('CREATE INDEX IF NOT EXISTS commandes_date ON commandes (date)'),
    ])
    .then(() => ajouterColonnes(db))
    .catch((e) => {
      tablePrete = undefined;
      throw e;
    });
  return tablePrete;
}

const versObjet = (l: Ligne): CommandeEnregistree => ({
  id: l.id,
  numero: l.numero ?? null,
  creeLe: l.cree_le,
  date: l.date,
  creneau: l.creneau,
  nom: l.nom,
  telephone: l.telephone,
  email: l.email,
  remarque: l.remarque,
  lignes: JSON.parse(l.lignes),
  total: l.total,
  statut: l.statut,
  evenement: l.evenement ?? null,
  arrhesRecues: !!l.arrhes_recues,
  apitic: !!l.apitic,
  sms: !!l.sms,
  smsEnvoyeLe: l.sms_envoye ?? null,
  arrhes: l.arrhes ?? null,
  payeEnLigne: l.paye_en_ligne ?? null,
  paiementRef: l.paiement_ref ?? null,
  sessionStripe: l.session_stripe ?? null,
  relances: l.relances ?? 0,
  relanceLe: l.relance_le ?? null,
  rappelEnvoyeLe: l.rappel_envoye ?? null,
  emailStatut: l.email_statut ?? null,
  paiementAlerte: l.paiement_alerte ?? null,
  quantitesConfirmees: l.quantites_confirmees ?? null,
});

export type NouvelleCommande = Pick<CommandeEnregistree, 'date' | 'creneau' | 'nom' | 'telephone' | 'email' | 'remarque' | 'lignes' | 'total' | 'evenement' | 'arrhes'> & { sms?: boolean };

/** `nouvelle` est faux si cette commande est déjà enregistrée (deuxième envoi après une coupure). */
export async function enregistrerCommande(db: D1Database, c: NouvelleCommande, id: string = crypto.randomUUID()) {
  await preparer(db);
  const { meta } = await db
    .prepare(
      'INSERT OR IGNORE INTO commandes (id, cree_le, date, creneau, nom, telephone, email, remarque, lignes, total, evenement, sms, arrhes, numero) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(numero), 1000) + 1 FROM commandes))',
    )
    .bind(id, new Date().toISOString(), c.date, c.creneau, c.nom, c.telephone, c.email ?? null, c.remarque ?? null, JSON.stringify(c.lignes), c.total, c.evenement ?? null, c.sms ? 1 : 0, c.arrhes ?? null)
    .run();
  return { id, nouvelle: !!meta.changes };
}

/**
 * Note un paiement Stripe. Stripe nous prévient deux fois (retour du client et
 * notification serveur) : seule la première renvoie « nouveau ».
 */
export async function noterPaiement(db: D1Database, id: string, montant: number, ref: string): Promise<'nouveau' | 'deja-note' | 'autre-paiement'> {
  await preparer(db);
  const { meta } = await db
    .prepare('UPDATE commandes SET arrhes_recues = 1, paye_en_ligne = ?, paiement_ref = ? WHERE id = ? AND paiement_ref IS NULL')
    .bind(montant, ref, id)
    .run();
  if (meta.changes) return 'nouveau';
  return (await commandeParId(db, id))?.paiementRef === ref ? 'deja-note' : 'autre-paiement';
}

/** Note la page de paiement ouverte ; faux si une autre a été ouverte entre-temps (deux onglets). */
export async function noterSession(db: D1Database, id: string, session: string, precedente: string | null) {
  await preparer(db);
  const { meta } = await db.prepare('UPDATE commandes SET session_stripe = ? WHERE id = ? AND session_stripe IS ?').bind(session, id, precedente).run();
  return !!meta.changes;
}

/** Garde la trace d'un paiement à vérifier ; faux s'il est déjà noté. */
export async function noterAlerte(db: D1Database, id: string, texte: string, ref: string) {
  await preparer(db);
  const { meta } = await db
    .prepare("UPDATE commandes SET paiement_alerte = TRIM(COALESCE(paiement_alerte, '') || ' ' || ?) WHERE id = ? AND INSTR(COALESCE(paiement_alerte, ''), ?) = 0")
    .bind(`${texte} (référence ${ref})`, id, ref)
    .run();
  return !!meta.changes;
}
export async function classerAlerte(db: D1Database, id: string) {
  await preparer(db);
  await db.prepare('UPDATE commandes SET paiement_alerte = NULL WHERE id = ?').bind(id).run();
}
export async function commandesAVerifier(db: D1Database) {
  await preparer(db);
  const { results } = await db.prepare('SELECT * FROM commandes WHERE paiement_alerte IS NOT NULL ORDER BY date').all<Ligne>();
  return results.map(versObjet);
}

export async function noterEmail(db: D1Database, id: string, statut: string) {
  await preparer(db);
  await db.prepare('UPDATE commandes SET email_statut = ? WHERE id = ?').bind(statut.slice(0, 200), id).run();
}

/**
 * Réserve un envoi unique (confirmation des arrhes, rappel du jour) avant de
 * l'effectuer : deux exécutions simultanées n'envoient jamais deux fois.
 */
export async function reserverEnvoi(db: D1Database, id: string, envoi: 'validation' | 'rappel') {
  await preparer(db);
  const colonne = envoi === 'validation' ? 'validation_envoyee' : 'rappel_envoye';
  const { meta } = await db.prepare(`UPDATE commandes SET ${colonne} = ? WHERE id = ? AND ${colonne} IS NULL`).bind(new Date().toISOString(), id).run();
  return !!meta.changes;
}
export async function libererEnvoi(db: D1Database, id: string, envoi: 'validation' | 'rappel') {
  const colonne = envoi === 'validation' ? 'validation_envoyee' : 'rappel_envoye';
  await db.prepare(`UPDATE commandes SET ${colonne} = NULL WHERE id = ?`).bind(id).run();
}

export async function noterRelance(db: D1Database, id: string, jour: string) {
  await preparer(db);
  await db.prepare('UPDATE commandes SET relances = COALESCE(relances, 0) + 1, relance_le = ? WHERE id = ?').bind(jour, id).run();
}

/** Commandes dont la date de retrait est comprise entre `du` et `au` (inclus). */
export async function commandesEntre(db: D1Database, du: string, au: string) {
  await preparer(db);
  const { results } = await db.prepare('SELECT * FROM commandes WHERE date BETWEEN ? AND ? ORDER BY date, cree_le').bind(du, au).all<Ligne>();
  return results.map(versObjet);
}

/** Toutes les commandes conservées, de la dernière reçue à la plus ancienne (recherche du planning). */
export async function toutesLesCommandes(db: D1Database) {
  await preparer(db);
  const { results } = await db.prepare('SELECT * FROM commandes ORDER BY cree_le DESC').all<Ligne>();
  return results.map(versObjet);
}

/** Dernière commande reçue : la tablette de la boutique compare pour sonner à chaque nouvelle. */
export async function derniereCommande(db: D1Database) {
  await preparer(db);
  const l = await db.prepare('SELECT * FROM commandes ORDER BY cree_le DESC LIMIT 1').first<Ligne>();
  return l ? versObjet(l) : null;
}

export async function commandeParId(db: D1Database, id: string) {
  await preparer(db);
  const l = await db.prepare('SELECT * FROM commandes WHERE id = ?').bind(id).first<Ligne>();
  return l ? versObjet(l) : null;
}

export async function marquerSmsEnvoye(db: D1Database, id: string) {
  await preparer(db);
  await db.prepare('UPDATE commandes SET sms_envoye = ? WHERE id = ?').bind(new Date().toISOString(), id).run();
}

export async function changerStatut(db: D1Database, id: string, statut: Statut) {
  if (!(statut in STATUTS)) throw new Error('Statut inconnu');
  await preparer(db);
  await db.prepare('UPDATE commandes SET statut = ? WHERE id = ?').bind(statut, id).run();
}

/** Commandes de temps forts à venir dont les arrhes ne sont pas encore reçues. */
export async function commandesSansArrhes(db: D1Database, depuis: string) {
  await preparer(db);
  const { results } = await db
    .prepare("SELECT * FROM commandes WHERE evenement IS NOT NULL AND COALESCE(arrhes_recues, 0) = 0 AND statut != 'annulee' AND date >= ? ORDER BY date, cree_le")
    .bind(depuis)
    .all<Ligne>();
  return results.map(versObjet);
}

export async function changerSuivi(db: D1Database, id: string, champ: 'arrhes' | 'apitic', valeur: boolean) {
  await preparer(db);
  // Le nom de colonne vient de cette liste fermée, jamais de la requête.
  const colonne = champ === 'arrhes' ? 'arrhes_recues' : 'apitic';
  await db.prepare(`UPDATE commandes SET ${colonne} = ? WHERE id = ?`).bind(valeur ? 1 : 0, id).run();
}

export async function confirmerQuantites(db: D1Database, id: string, note: string | null) {
  await preparer(db);
  await db.prepare('UPDATE commandes SET quantites_confirmees = ? WHERE id = ?').bind(note, id).run();
}

/** Commandes restant à préparer, de la plus proche à la plus lointaine. */
export async function commandesAPreparer(db: D1Database, depuis: string) {
  await preparer(db);
  const { results } = await db.prepare("SELECT * FROM commandes WHERE statut = 'a-preparer' AND date >= ? ORDER BY date, cree_le").bind(depuis).all<Ligne>();
  return results.map(versObjet);
}

export const auPoids = (c: Pick<CommandeEnregistree, 'lignes'>) => c.lignes.some((l) => l.aLaPesee);
/** Le client doit être appelé avant de couper. */
export const aAppeler = (c: CommandeEnregistree) => c.statut === 'a-preparer' && c.quantitesConfirmees === null && auPoids(c);
/** Produits à compter dans « À préparer » : ceux au poids seulement une fois l'appel passé. */
const lignesAPreparer = (c: CommandeEnregistree) => (c.statut !== 'a-preparer' ? [] : c.lignes.filter((l) => !l.aLaPesee || c.quantitesConfirmees !== null));

/** Supprime les commandes retirées avant `avant` (engagement des mentions légales). */
export async function purgerCommandes(db: D1Database, avant: string) {
  await preparer(db);
  const { meta } = await db.prepare('DELETE FROM commandes WHERE date < ?').bind(avant).run();
  return meta.changes ?? 0;
}

/** Trie par créneau dans l'ordre défini dans l'admin, puis par heure de commande. */
export function trierParCreneau(commandes: CommandeEnregistree[], creneaux: string[]) {
  const rang = (c: string) => {
    const h = c.match(/(\d{1,2})\s*h\s*(\d{2})?/);
    if (h) return Number(h[1]) * 60 + Number(h[2] ?? 0);
    const i = creneaux.indexOf(c);
    return 10_000 + (i === -1 ? creneaux.length : i);
  };
  return [...commandes].sort((a, b) => a.date.localeCompare(b.date) || rang(a.creneau) - rang(b.creneau) || a.creeLe.localeCompare(b.creeLe));
}

/** Quantités restant à préparer par plat : une commande prête, retirée ou annulée n'y figure plus. */
export function totauxParPlat(commandes: CommandeEnregistree[]) {
  const totaux = new Map<string, { quantite: number; unite: string }>();
  for (const c of commandes) {
    for (const l of lignesAPreparer(c)) {
      const t = totaux.get(l.nom) ?? { quantite: 0, unite: l.unite };
      t.quantite += l.quantite;
      totaux.set(l.nom, t);
    }
  }
  return [...totaux].map(([nom, t]) => ({ nom, ...t })).sort((a, b) => b.quantite - a.quantite);
}

/** Nombre de volailles restant à farcir, par farce. */
export function totauxParFarce(commandes: CommandeEnregistree[]) {
  const totaux = new Map<string, number>();
  for (const c of commandes) {
    for (const l of lignesAPreparer(c)) if (l.farce) totaux.set(l.farce, (totaux.get(l.farce) ?? 0) + l.quantite);
  }
  return [...totaux].map(([nom, quantite]) => ({ nom, quantite }));
}

/** Nombre de plats à servir avec une sauce, par sauce. */
export function totauxParSauce(commandes: CommandeEnregistree[]) {
  const totaux = new Map<string, number>();
  for (const c of commandes) {
    for (const l of lignesAPreparer(c)) if (l.sauce) totaux.set(l.sauce, (totaux.get(l.sauce) ?? 0) + l.quantite);
  }
  return [...totaux].map(([nom, quantite]) => ({ nom, quantite }));
}
