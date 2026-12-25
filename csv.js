// Lecture et ecriture du fichier CSV (separateur ";", compatible Excel en francais).

const ENTETE = 'date;heure;km;dur\u00E9e;description';
const BOM = '\uFEFF';

function deux(nombre) {
  return String(nombre).padStart(2, '0');
}

function proteger(texte) {
  return /[;"\r\n]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

export function trierParDate(trajets) {
  return [...trajets].sort((a, b) =>
    `${a.date} ${a.heure} ${a.id}`.localeCompare(`${b.date} ${b.heure} ${b.id}`));
}

export function genererCsv(trajets) {
  const lignes = trierParDate(trajets).map((t) => [
    t.date.split('-').reverse().join('/'),
    t.heure,
    String(t.km).replace('.', ','),
    `${Math.floor(t.duree / 60)}:${deux(t.duree % 60)}`,
    proteger(t.description),
  ].join(';'));
  return `${BOM + [ENTETE, ...lignes].join('\r\n')}\r\n`;
}

// Excel peut reenregistrer le fichier en Windows-1252 : on accepte les deux encodages.
export function decoder(octets) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder('windows-1252').decode(octets);
  }
}

// Decoupe le texte en lignes de champs. Une ligne commencant par # est un commentaire.
function decouper(texte) {
  const lignes = [];
  let i = 0;
  let numero = 1;
  while (i < texte.length) {
    if (texte[i] === '#') {
      while (i < texte.length && texte[i] !== '\n') i++;
      i++;
      numero++;
      continue;
    }
    const ligne = { numero, champs: [] };
    let champ = '';
    let guillemets = false;
    for (; i < texte.length; i++) {
      const c = texte[i];
      if (c === '\n') numero++;
      if (guillemets) {
        if (c !== '"') champ += c;
        else if (texte[i + 1] === '"') { champ += '"'; i++; } else guillemets = false;
      } else if (c === '"' && champ === '') guillemets = true;
      else if (c === ';') { ligne.champs.push(champ); champ = ''; } else if (c === '\n') break;
      else champ += c;
    }
    i++;
    ligne.champs.push(champ);
    if (ligne.champs.some((v) => v.trim() !== '')) lignes.push(ligne);
  }
  return lignes;
}

function lireDate(texte) {
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texte);
  let parties = m && [m[3], m[2], m[1]];
  if (!parties) {
    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texte);
    parties = m && [m[1], m[2], m[3]];
  }
  if (!parties) return null;
  const [annee, mois, jour] = parties.map(Number);
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (date.getUTCMonth() !== mois - 1 || date.getUTCDate() !== jour) return null;
  return `${annee}-${deux(mois)}-${deux(jour)}`;
}

// Accepte 1:05, 01:05:00, 1h05 et 1 h 05.
function lireHeures(texte) {
  const m = /^(\d{1,3})\s*[:h]\s*(\d{1,2})(?::\d{2})?$/i.exec(texte);
  return m && Number(m[2]) < 60 ? [Number(m[1]), Number(m[2])] : null;
}

export function lireKm(texte) {
  const propre = texte.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(propre)) return null;
  const km = Math.round(Number(propre) * 100) / 100;
  return km > 0 && km < 10000 ? km : null;
}

export function nettoyer(texte) {
  return texte.replace(/\s+/g, ' ').trim();
}

export function analyserCsv(texte) {
  const trajets = [];
  const erreurs = [];
  const lignes = decouper(texte.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
  lignes.forEach(({ numero, champs }, index) => {
    const [date, heure, km, duree, ...reste] = champs.map((c) => c.trim());
    if (index === 0 && date.toLowerCase() === 'date') return;
    const dateLue = lireDate(date);
    const heureLue = lireHeures(heure || '');
    const kmLus = lireKm(km || '');
    const dureeLue = lireHeures(duree || '');
    const minutes = dureeLue ? dureeLue[0] * 60 + dureeLue[1] : 0;
    if (!dateLue || !heureLue || heureLue[0] > 23 || kmLus === null || minutes === 0) {
      erreurs.push(numero);
      return;
    }
    trajets.push({
      date: dateLue,
      heure: heureLue.map(deux).join(':'),
      km: kmLus,
      duree: minutes,
      description: nettoyer(reste[0] || ''),
    });
  });
  return { trajets, erreurs };
}
