// Stockage local (IndexedDB) et fusion des donnees entre telephones.

const NOM_BASE = 'conduite-accompagnee';
// N'augmenter cette version que pour changer la structure, sans jamais supprimer un magasin.
const VERSION_BASE = 1;

let promesseBase = null;

function ouvrir() {
  if (!promesseBase) {
    promesseBase = new Promise((resoudre, rejeter) => {
      const demande = indexedDB.open(NOM_BASE, VERSION_BASE);
      demande.onupgradeneeded = () => {
        const base = demande.result;
        if (!base.objectStoreNames.contains('trajets')) base.createObjectStore('trajets', { keyPath: 'id' });
        if (!base.objectStoreNames.contains('reglages')) base.createObjectStore('reglages');
      };
      demande.onsuccess = () => {
        const base = demande.result;
        base.onversionchange = () => { base.close(); promesseBase = null; };
        base.onclose = () => { promesseBase = null; };
        resoudre(base);
      };
      demande.onerror = () => { promesseBase = null; rejeter(demande.error); };
    });
  }
  return promesseBase;
}

function attendre(demande) {
  return new Promise((resoudre, rejeter) => {
    demande.onsuccess = () => resoudre(demande.result);
    demande.onerror = () => rejeter(demande.error);
  });
}

// Execute une action dans une seule transaction : tout est enregistre, ou rien.
async function transaction(magasins, mode, action) {
  const base = await ouvrir();
  const tx = base.transaction(magasins, mode);
  const fin = new Promise((resoudre, rejeter) => {
    tx.oncomplete = () => resoudre();
    tx.onabort = () => rejeter(tx.error || new Error('Transaction annulee'));
  });
  fin.catch(() => {});
  let resultat;
  try {
    resultat = await action(tx);
  } catch (erreur) {
    try { tx.abort(); } catch { /* deja terminee */ }
    throw erreur;
  }
  await fin;
  return resultat;
}

// --- Reglages ---

export function lireReglage(cle) {
  return transaction(['reglages'], 'readonly', (tx) => attendre(tx.objectStore('reglages').get(cle)));
}

export function ecrireReglage(cle, valeur) {
  return transaction(['reglages'], 'readwrite', (tx) => attendre(tx.objectStore('reglages').put(valeur, cle)));
}

export function supprimerReglage(cle) {
  return transaction(['reglages'], 'readwrite', (tx) => attendre(tx.objectStore('reglages').delete(cle)));
}

// La date de depart est partagee entre telephones : elle porte sa date de modification.
export function ecrireDateDepart(valeur) {
  return transaction(['reglages'], 'readwrite', async (tx) => {
    const magasin = tx.objectStore('reglages');
    const ancienne = await attendre(magasin.get('dateDepart'));
    await attendre(magasin.put({ valeur, modifie: horodatage(ancienne) }, 'dateDepart'));
  });
}

// --- Trajets ---

// Toujours plus recent que la version precedente, meme si l'horloge du telephone retarde.
function horodatage(ancien) {
  return Math.max(Date.now(), ancien ? ancien.modifie + 1 : 0);
}

export async function lireTrajets() {
  const tous = await transaction(['trajets'], 'readonly', (tx) => attendre(tx.objectStore('trajets').getAll()));
  return tous.filter((t) => !t.supprime);
}

export function enregistrerTrajet(id, champs) {
  return transaction(['trajets'], 'readwrite', async (tx) => {
    const magasin = tx.objectStore('trajets');
    const identifiant = id || nouvelId();
    const ancien = await attendre(magasin.get(identifiant));
    await attendre(magasin.put(creerTrajet(identifiant, champs, horodatage(ancien))));
  });
}

// Le trajet reste en base avec un marqueur, pour que la suppression se propage.
export function supprimerTrajet(id) {
  return transaction(['trajets'], 'readwrite', async (tx) => {
    const magasin = tx.objectStore('trajets');
    const ancien = await attendre(magasin.get(id));
    if (ancien) await attendre(magasin.put(marquerSupprime(ancien)));
  });
}

// Ajoute les trajets importes, sauf ceux dont les cinq champs existent deja.
export async function importerTrajets(liste) {
  // Les identifiants sont calcules avant la transaction, qui se fermerait sinon.
  const candidats = [];
  for (const champs of liste) candidats.push({ champs, id: await idImport(champs) });
  return transaction(['trajets'], 'readwrite', async (tx) => {
    const magasin = tx.objectStore('trajets');
    const existants = new Map((await attendre(magasin.getAll())).map((t) => [t.id, t]));
    const contenus = new Set([...existants.values()].filter((t) => !t.supprime).map(cleContenu));
    let ajoutes = 0;
    let doublons = 0;
    for (const { champs, id } of candidats) {
      const cle = cleContenu(champs);
      if (contenus.has(cle)) { doublons++; continue; }
      const ancien = existants.get(id);
      // Identifiant deja pris par un trajet modifie depuis : ne pas l'ecraser.
      const identifiant = ancien && !ancien.supprime ? nouvelId() : id;
      const trajet = creerTrajet(identifiant, champs, horodatage(existants.get(identifiant)));
      await attendre(magasin.put(trajet));
      existants.set(identifiant, trajet);
      contenus.add(cle);
      ajoutes++;
    }
    return { ajoutes, doublons };
  });
}

function creerTrajet(id, champs, modifie) {
  return {
    id,
    date: champs.date,
    heure: champs.heure,
    km: champs.km,
    duree: champs.duree,
    description: champs.description,
    modifie,
    supprime: false,
  };
}

function marquerSupprime(trajet) {
  return { ...trajet, description: '', supprime: true, modifie: horodatage(trajet) };
}

export function cleContenu(t) {
  return JSON.stringify([t.date, t.heure, t.km, t.duree, t.description]);
}

function versHexa(octets) {
  return [...octets].map((o) => o.toString(16).padStart(2, '0')).join('');
}

function nouvelId() {
  return versHexa(crypto.getRandomValues(new Uint8Array(16)));
}

// Meme ligne CSV = meme identifiant sur tous les telephones, donc pas de doublon apres fusion.
const PREFIXE_IMPORT = 'csv-';

async function idImport(champs) {
  const donnees = new TextEncoder().encode(cleContenu(champs));
  const empreinte = new Uint8Array(await crypto.subtle.digest('SHA-256', donnees));
  return PREFIXE_IMPORT + versHexa(empreinte.slice(0, 16));
}

// --- Fusion ---

const MOTIF_DATE = /^\d{4}-\d{2}-\d{2}$/;

function trajetValide(t) {
  return Boolean(t) && typeof t.id === 'string' && t.id !== ''
    && MOTIF_DATE.test(t.date) && /^\d{2}:\d{2}$/.test(t.heure)
    && Number.isFinite(t.km) && Number.isFinite(t.duree)
    && typeof t.description === 'string'
    && Number.isFinite(t.modifie) && typeof t.supprime === 'boolean';
}

// Refuse tout fichier inattendu : mieux vaut une erreur qu'une perte de donnees.
export function verifierDistant(donnees) {
  const depart = donnees && donnees.dateDepart;
  const departValide = depart === null || (Boolean(depart) && Number.isFinite(depart.modifie)
    && (depart.valeur === '' || MOTIF_DATE.test(depart.valeur)));
  if (!donnees || donnees.version !== 1 || !departValide
    || !Array.isArray(donnees.trajets) || !donnees.trajets.every(trajetValide)) {
    throw new Error('Fichier de synchronisation illisible');
  }
}

// La modification la plus recente gagne. A egalite, le choix est le meme sur tous les telephones.
function plusRecent(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.modifie !== b.modifie) return a.modifie > b.modifie ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

function canonique(t) {
  return { ...creerTrajet(t.id, t, t.modifie), supprime: t.supprime };
}

export function fusionner(local, distant) {
  const parId = new Map();
  for (const t of [...local.trajets, ...distant.trajets]) {
    const propre = canonique(t);
    parId.set(propre.id, plusRecent(parId.get(propre.id), propre));
  }
  // Un trajet importe d'un CSV peut deja exister sur l'autre telephone sous son identifiant d'origine.
  const actifs = [...parId.values()].filter((t) => !t.supprime);
  const origines = new Set(actifs.filter((t) => !t.id.startsWith(PREFIXE_IMPORT)).map(cleContenu));
  for (const t of actifs) {
    if (t.id.startsWith(PREFIXE_IMPORT) && origines.has(cleContenu(t))) parId.set(t.id, marquerSupprime(t));
  }
  const depart = plusRecent(local.dateDepart, distant.dateDepart);
  return {
    version: 1,
    dateDepart: depart ? { valeur: depart.valeur, modifie: depart.modifie } : null,
    trajets: [...parId.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}

// Fusionne les donnees distantes dans la base, sans perdre une saisie faite en meme temps.
export function fusionnerDansBase(distant) {
  return transaction(['trajets', 'reglages'], 'readwrite', async (tx) => {
    const trajets = tx.objectStore('trajets');
    const reglages = tx.objectStore('reglages');
    const local = {
      trajets: await attendre(trajets.getAll()),
      dateDepart: (await attendre(reglages.get('dateDepart'))) || null,
    };
    const resultat = fusionner(local, distant || { trajets: [], dateDepart: null });
    const avant = new Map(local.trajets.map((t) => [t.id, JSON.stringify(canonique(t))]));
    for (const t of resultat.trajets) {
      if (avant.get(t.id) !== JSON.stringify(t)) await attendre(trajets.put(t));
    }
    if (resultat.dateDepart) await attendre(reglages.put(resultat.dateDepart, 'dateDepart'));
    return resultat;
  });
}
