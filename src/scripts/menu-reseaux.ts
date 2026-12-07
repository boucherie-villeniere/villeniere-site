// Menu d'un temps fort en images pour les réseaux sociaux : la même carte que le
// menu imprimé, répartie sur des visuels de 1080 px de large (dessinés à 540 px, exportés en double).
import { toSvg } from 'html-to-image';

export type FormatReseau = 'story' | 'publication';
/** Story : 1080 × 1920. Publication : 1080 × 1350, le portrait 4:5 d'Instagram et Facebook. */
export const HAUTEURS: Record<FormatReseau, number> = { story: 960, publication: 675 };
const LARGEUR = 540;
/** Du plus lisible au plus petit : on garde la plus grande taille qui demande le moins d'images. */
const TAILLES = [18, 17.5, 17, 16.5, 16, 15.5, 15];
const REMPLISSAGE_MIN = 0.35;
/** Une image peu remplie est agrandie jusque-là, pour rester lisible sur un téléphone. */
const TAILLE_MAX = 22;
const REMPLISSAGE_VISE = 0.8;

const gabarit = (id: string) => (document.getElementById(id) as HTMLTemplateElement).content.firstElementChild!.cloneNode(true) as HTMLElement;
// appendChild : les types de Cloudflare redéfinissent append().
const ajouter = (parent: HTMLElement, ...enfants: Node[]) => enfants.forEach((e) => parent.appendChild(e));
const deborde = (zone: HTMLElement) => zone.scrollHeight > zone.clientHeight + 1;

/** Blocs regroupés par rubrique ; ceux de la fin (allergènes, pied de carte) forment le dernier groupe. */
function grouper(blocs: HTMLElement[]) {
  const groupes: HTMLElement[][] = [];
  let precedente: Element | null | undefined;
  for (const b of blocs) {
    const rubrique = b.closest('.cm-rubrique');
    if (!groupes.length || rubrique !== precedente) groupes.push([]);
    precedente = rubrique;
    const copie = b.cloneNode(true) as HTMLElement;
    // « Ballotin | 2 à 3 personnes » : le détail passe sous le nom, sans la barre.
    copie.querySelectorAll('.cm-detail:not(.cm-detail--dessous)').forEach((d) => (d.textContent = d.textContent!.replace(/^\s*\|\s*/, '')));
    groupes.at(-1)!.push(copie);
  }
  return groupes;
}

function tientEnReduisant(zone: HTMLElement, blocs: HTMLElement[], taille: number) {
  const visuel = zone.parentElement!;
  ajouter(zone, ...blocs);
  for (let t = taille; t >= TAILLES.at(-1)!; t -= 0.25) {
    visuel.style.setProperty('--taille', `${t}px`);
    if (!deborde(zone)) return true;
  }
  blocs.forEach((b) => b.remove());
  visuel.style.setProperty('--taille', `${taille}px`);
  return false;
}

function repartir(groupes: HTMLElement[][], format: FormatReseau, taille: number, conteneur: HTMLElement) {
  conteneur.innerHTML = '';
  const visuels: HTMLElement[] = [];
  const nouveau = () => {
    const v = gabarit('tpl-visuel');
    v.classList.add(`visuel--${format}`);
    v.style.setProperty('--taille', `${taille}px`);
    ajouter(conteneur, v);
    visuels.push(v);
    return v.querySelector('.visuel-contenu') as HTMLElement;
  };
  let zone = nouveau();
  for (const groupe of groupes) {
    const copies = groupe.map((b) => b.cloneNode(true) as HTMLElement);
    // Une rubrique reste entière si elle tient ; sinon elle commence sur une nouvelle image.
    ajouter(zone, ...copies);
    if (!deborde(zone)) continue;
    copies.forEach((b) => b.remove());
    if (zone.children.length) zone = nouveau();
    const titre = groupe.find((b) => b.classList.contains('cm-titre'));
    const entetes = groupe.find((b) => b.classList.contains('cm-entetes'));
    // Un tableau de prix ne se coupe pas : son image passe en plus petit s'il le faut.
    if (entetes && tientEnReduisant(zone, copies, taille)) continue;
    for (const b of copies) {
      // Vraiment trop long : la présentation sur une image, le tableau sur la suivante.
      if (b.classList.contains('cm-entetes') && zone.children.length > 1) {
        zone = nouveau();
        if (titre) ajouter(zone, titre.cloneNode(true));
      }
      ajouter(zone, b);
      if (!deborde(zone) || zone.children.length === 1) continue;
      const aDeplacer = [b];
      b.remove();
      while (zone.children.length > 1 && zone.lastElementChild!.hasAttribute('data-garder-avec-suite')) {
        const prec = zone.lastElementChild as HTMLElement;
        aDeplacer.unshift(prec);
        prec.remove();
      }
      zone = nouveau();
      if (titre) ajouter(zone, titre.cloneNode(true));
      // Tableau coupé : les noms de colonnes sont répétés.
      if (entetes && b.classList.contains('cm-variantes') && !aDeplacer.some((x) => x.classList.contains('cm-entetes'))) ajouter(zone, entetes.cloneNode(true));
      ajouter(zone, ...aDeplacer);
    }
  }
  return visuels;
}

function remplissage(visuel: HTMLElement) {
  const zone = visuel.querySelector('.visuel-contenu') as HTMLElement;
  const premier = zone.firstElementChild as HTMLElement;
  const dernier = zone.lastElementChild as HTMLElement;
  return (dernier.offsetTop + dernier.offsetHeight - premier.offsetTop) / zone.clientHeight;
}

function agrandir(visuel: HTMLElement) {
  const zone = visuel.querySelector('.visuel-contenu') as HTMLElement;
  // Un tableau agrandi couperait les noms en deux lignes.
  if (zone.querySelector('.cm-entetes')) return;
  let taille = parseFloat(visuel.style.getPropertyValue('--taille'));
  while (taille < TAILLE_MAX && remplissage(visuel) < REMPLISSAGE_VISE) {
    visuel.style.setProperty('--taille', `${taille + 0.5}px`);
    if (deborde(zone)) {
      visuel.style.setProperty('--taille', `${taille}px`);
      return;
    }
    taille += 0.5;
  }
}

/** Met en page les visuels dans `conteneur` et les renvoie dans l'ordre. */
export function composer(blocs: HTMLElement[], format: FormatReseau, conteneur: HTMLElement) {
  const groupes = grouper(blocs);
  const titres = groupes.flat().filter((b) => b.classList.contains('cm-titre')).length;
  const essais = TAILLES.map((taille) => {
    const v = repartir(groupes, format, taille, conteneur);
    // Une image presque vide compte double, une rubrique coupée pour une demie.
    const coupures = v.reduce((n, x) => n + x.querySelectorAll('.cm-titre').length, 0) - titres;
    return { taille, note: v.length + v.filter((x) => remplissage(x) < REMPLISSAGE_MIN).length + coupures / 2 };
  });
  const meilleure = Math.min(...essais.map((e) => e.note));
  repartir(groupes, format, essais.find((e) => e.note === meilleure)!.taille, conteneur);
  const pages = [...conteneur.children] as HTMLElement[];
  pages.forEach((v) => {
    agrandir(v);
    v.querySelector('.visuel-contenu')!.classList.add('visuel-contenu--centre');
  });

  const couverture = gabarit('tpl-visuel-couverture');
  const fin = gabarit('tpl-visuel-fin');
  for (const v of [couverture, fin]) v.classList.add(`visuel--${format}`);
  const visuels = [couverture, ...pages, fin];

  // Aperçu réduit, sans toucher au visuel lui-même : l'image exportée garde sa taille.
  const echelle = Math.min(0.62, (document.documentElement.clientWidth - 32) / LARGEUR);
  conteneur.replaceChildren(
    ...visuels.map((v) => {
      const vignette = document.createElement('figure');
      vignette.className = 'vignette';
      const cadre = document.createElement('div');
      cadre.style.cssText = `width:${LARGEUR * echelle}px;height:${HAUTEURS[format] * echelle}px`;
      const reduit = document.createElement('div');
      reduit.style.cssText = `width:${LARGEUR}px;transform:scale(${echelle});transform-origin:0 0`;
      ajouter(reduit, v);
      ajouter(cadre, reduit);
      ajouter(vignette, cadre);
      return vignette;
    }),
  );
  return visuels;
}

const enDonnees = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`police ${r.status}`);
  const blob = await r.blob();
  return new Promise<string>((ok, ko) => {
    const l = new FileReader();
    l.onload = () => ok(l.result as string);
    l.onerror = ko;
    l.readAsDataURL(blob);
  });
};

/** Les polices à embarquer dans l'image : l'alphabet latin seulement, en woff2. */
async function chargerPolices() {
  const regles = [...document.styleSheets].flatMap((feuille) => {
    try {
      return [...feuille.cssRules].filter((r): r is CSSFontFaceRule => r instanceof CSSFontFaceRule).map((regle) => ({ regle, base: feuille.href ?? location.href }));
    } catch {
      return [];
    }
  });
  const css = await Promise.all(
    regles.map(async ({ regle, base }) => {
      const s = regle.style;
      const plage = s.getPropertyValue('unicode-range');
      const url = s.getPropertyValue('src').match(/url\(["']?([^"')]+)["']?\)\s*format\(["']?woff2/)?.[1];
      if (!url || (plage && !/U\+0+-0*FF\b/i.test(plage))) return '';
      const donnees = await enDonnees(new URL(url, base).href);
      return `@font-face{font-family:${s.getPropertyValue('font-family')};font-style:${s.getPropertyValue('font-style') || 'normal'};font-weight:${s.getPropertyValue('font-weight') || '400'};src:url(${donnees}) format("woff2")}`;
    }),
  );
  return css.join('');
}
let polices: Promise<string> | undefined;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function enImage(visuel: HTMLElement, format: FormatReseau, nom: string) {
  polices ??= chargerPolices();
  // Un dessin pas encore chargé serait copié avec une hauteur nulle.
  await Promise.all([...visuel.querySelectorAll('img')].map((i) => i.decode()));
  const hauteur = HAUTEURS[format];
  const image = new Image();
  image.src = await toSvg(visuel, { width: LARGEUR, height: hauteur, fontEmbedCSS: await polices });
  await image.decode();
  const toile = document.createElement('canvas');
  toile.width = LARGEUR * 2;
  toile.height = hauteur * 2;
  const ctx = toile.getContext('2d')!;
  // Au premier tracé, les polices et les dessins embarqués ne sont pas toujours prêts : on trace, on attend, on recommence.
  for (const attente of [0, 150, 150]) {
    await pause(attente);
    ctx.clearRect(0, 0, toile.width, toile.height);
    ctx.drawImage(image, 0, 0, toile.width, toile.height);
  }
  const blob = await new Promise<Blob | null>((r) => toile.toBlob(r, 'image/png'));
  if (!blob) throw new Error('image vide');
  return new File([blob], nom, { type: 'image/png' });
}

/** Sur téléphone et tablette : le menu de partage (Instagram, Enregistrer les images…). */
export const partageable = (fichiers: File[]) => matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: fichiers });

export async function remettre(fichiers: File[]) {
  if (partageable(fichiers)) {
    // Partage refermé sans rien choisir : ce n'est pas une erreur.
    await navigator.share({ files: fichiers }).catch((e) => {
      if (e?.name !== 'AbortError') throw e;
    });
    return;
  }
  for (const f of fichiers) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    // Trop rapprochés, certains navigateurs n'en gardent qu'un.
    await pause(250);
  }
}
