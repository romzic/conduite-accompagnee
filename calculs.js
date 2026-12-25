// Calculs de dates et mise en forme. Les dates sont des textes AAAA-MM-JJ, sans fuseau horaire.

export const OBJECTIF_KM = 3000;

const formatKm = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, useGrouping: false });
const formatDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function deux(nombre) {
  return String(nombre).padStart(2, '0');
}

export function dateLocale(d = new Date()) {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

export function heureLocale(d = new Date()) {
  return `${deux(d.getHours())}:${deux(d.getMinutes())}`;
}

export function afficherKm(km) {
  return formatKm.format(km);
}

export function afficherDuree(minutes) {
  return `${Math.floor(minutes / 60)} h ${deux(minutes % 60)}`;
}

export function afficherDate(date) {
  return formatDate.format(new Date(`${date}T00:00:00Z`));
}

function enJours(date) {
  return Date.parse(`${date}T00:00:00Z`) / 86400000;
}

// Ajoute des mois. Si le jour n'existe pas (31 fevrier), prend le dernier jour du mois.
function ajouterMois(date, mois) {
  const [a, m, j] = date.split('-').map(Number);
  const dernier = new Date(Date.UTC(a, m + mois, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + mois, Math.min(j, dernier))).toISOString().slice(0, 10);
}

function pluriel(nombre, mot) {
  return `${nombre} ${mot}${nombre > 1 && !mot.endsWith('s') ? 's' : ''}`;
}

export function progressionAnnee(depart, aujourdhui) {
  const anniversaire = ajouterMois(depart, 12);
  const ecoules = enJours(aujourdhui) - enJours(depart);
  if (ecoules < 0) return { anniversaire, atteint: false, pourcentage: 0, texte: `Commence dans ${pluriel(-ecoules, 'jour')}` };
  let mois = 0;
  while (ajouterMois(depart, mois + 1) <= aujourdhui) mois++;
  const jours = enJours(aujourdhui) - enJours(ajouterMois(depart, mois));
  const atteint = aujourdhui >= anniversaire;
  return {
    anniversaire,
    atteint,
    pourcentage: Math.min(100, (ecoules / (enJours(anniversaire) - enJours(depart))) * 100),
    texte: atteint ? '1 an atteint' : `${pluriel(mois, 'mois')} et ${pluriel(jours, 'jour')}`,
  };
}

export function totaux(trajets) {
  // Somme en centiemes de km pour eviter les erreurs d'arrondi.
  const km = trajets.reduce((somme, t) => somme + Math.round(t.km * 100), 0) / 100;
  const minutes = trajets.reduce((somme, t) => somme + t.duree, 0);
  const atteint = km >= OBJECTIF_KM;
  return {
    km,
    minutes,
    atteint,
    // Arrondi vers le bas : 100 % ne s'affiche qu'une fois l'objectif atteint.
    pourcentage: Math.floor((km / OBJECTIF_KM) * 100),
    restants: Math.max(0, Math.round((OBJECTIF_KM - km) * 100) / 100),
  };
}
