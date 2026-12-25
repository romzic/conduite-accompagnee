// Ecrans et actions de l'application.

import * as db from './db.js';
import * as dropbox from './dropbox.js';
import { genererCsv, analyserCsv, decoder, lireKm, nettoyer, trierParDate } from './csv.js';
import {
  OBJECTIF_KM, afficherDate, afficherDuree, afficherKm, dateLocale, heureLocale, progressionAnnee, totaux,
} from './calculs.js';

const $ = (id) => document.getElementById(id);

// Un iPad recent se presente comme un Mac, mais avec un ecran tactile.
const estIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let trajets = [];
let dateDepart = null;
let connexion = 'non';
let compte = '';
let exportAuto = !estIOS;
let trajetOuvert = null;
let erreurSync = '';
let syncEnCours = false;

// --- Affichage ---

let minuterieMessage;

function afficherMessage(texte) {
  const zone = $('message');
  zone.textContent = texte;
  // Refermer puis rouvrir place le message au-dessus de la fenetre ouverte.
  if (zone.matches(':popover-open')) zone.hidePopover();
  zone.showPopover();
  clearTimeout(minuterieMessage);
  minuterieMessage = setTimeout(() => zone.hidePopover(), Math.max(4000, texte.length * 80));
}

// Lance une action et affiche son erreur eventuelle.
function essayer(action) {
  return async (evenement) => {
    try {
      await action(evenement);
    } catch (erreur) {
      console.error(erreur);
      afficherMessage(erreur instanceof TypeError ? 'Pas de r\u00E9seau, r\u00E9essaie plus tard.' : `${erreur.message}.`);
    }
  };
}

async function recharger() {
  [trajets, dateDepart, connexion, compte] = await Promise.all([
    db.lireTrajets(), db.lireReglage('dateDepart'), dropbox.etatConnexion(), dropbox.lireCompte(),
  ]);
  exportAuto = (await db.lireReglage('exportAuto')) ?? !estIOS;
  const dernierExport = await db.lireReglage('dernierExport');
  afficherTableau();
  afficherHistorique();
  afficherReglages(dernierExport);
}

function departEffectif() {
  if (dateDepart && dateDepart.valeur) return dateDepart.valeur;
  return trajets.reduce((min, t) => (!min || t.date < min ? t.date : min), '');
}

function afficherTableau() {
  const total = totaux(trajets);
  $('km-total').textContent = afficherKm(total.km);
  $('jauge-km').max = OBJECTIF_KM;
  $('jauge-km').value = total.km;
  $('jauge-km').closest('.carte').classList.toggle('atteint', total.atteint);
  $('km-pourcent').textContent = `${total.pourcentage} %`;
  $('km-restants').textContent = total.atteint ? 'Objectif atteint' : `Reste ${afficherKm(total.restants)} km`;
  $('temps-total').textContent = afficherDuree(total.minutes);

  const depart = departEffectif();
  const annee = depart && progressionAnnee(depart, dateLocale());
  $('jauge-an').value = annee ? annee.pourcentage : 0;
  $('jauge-an').closest('.carte').classList.toggle('atteint', Boolean(annee && annee.atteint));
  $('an-ecoule').textContent = annee ? annee.texte : 'Pas encore commenc\u00E9';
  $('an-depart').textContent = annee ? `D\u00E9part : ${afficherDate(depart)}` : 'D\u00E9bute au premier trajet';
  $('an-anniversaire').textContent = annee ? `1 an : ${afficherDate(annee.anniversaire)}` : '';
}

function creer(balise, classe, texte) {
  const element = document.createElement(balise);
  if (classe) element.className = classe;
  element.textContent = texte;
  return element;
}

function afficherHistorique() {
  $('historique-vide').hidden = trajets.length > 0;
  $('historique').replaceChildren(...trierParDate(trajets).reverse().map((t) => {
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.dataset.id = t.id;
    const resume = creer('span', 'resume', '');
    resume.append(creer('span', '', `${afficherKm(t.km)} km`), creer('span', '', afficherDuree(t.duree)));
    bouton.append(resume, creer('span', 'note', `${afficherDate(t.date)} \u00E0 ${t.heure}`));
    if (t.description) bouton.append(creer('span', 'note', t.description));
    const ligne = document.createElement('li');
    ligne.append(bouton);
    return ligne;
  }));
}

function texteEtat(dernierExport) {
  if (connexion === 'expire') return 'Dropbox d\u00E9connect\u00E9 : reconnecte-toi dans les r\u00E9glages';
  if (connexion === 'oui') {
    if (syncEnCours) return 'Synchronisation avec Dropbox\u2026';
    if (!navigator.onLine) return 'Hors ligne : envoi \u00E0 Dropbox d\u00E8s le retour du r\u00E9seau';
    if (erreurSync) return `${erreurSync}. Nouvel essai \u00E0 la prochaine ouverture`;
  }
  return texteDernierExport(dernierExport);
}

function texteDernierExport(dernierExport) {
  if (!dernierExport) return 'Aucun export pour l\u2019instant';
  const moment = new Date(dernierExport.moment);
  const lieu = dernierExport.vers === 'dropbox' ? 'vers Dropbox' : 'en fichier';
  return `Dernier export ${lieu} : ${afficherDate(dateLocale(moment))} \u00E0 ${heureLocale(moment)}`;
}

function afficherReglages(dernierExport) {
  $('etat-export').textContent = texteEtat(dernierExport);
  $('dernier-export').textContent = `${texteDernierExport(dernierExport)}.`;
  const reglee = Boolean(dateDepart && dateDepart.valeur);
  if (document.activeElement !== $('date-depart')) $('date-depart').value = departEffectif();
  $('aide-depart').textContent = reglee
    ? 'Date choisie par toi.'
    : 'Par d\u00E9faut : la date du premier trajet. R\u00E8gle-la si la conduite accompagn\u00E9e a commenc\u00E9 avant.';
  $('depart-auto').hidden = !reglee;
  $('export-auto').checked = exportAuto;

  $('etat-dropbox').textContent = !dropbox.estConfigure()
    ? 'Pas encore configur\u00E9 : suis le guide pour cr\u00E9er ta cl\u00E9 Dropbox. L\u2019application marche tr\u00E8s bien sans.'
    : { non: 'Non connect\u00E9.', oui: compte ? `Connect\u00E9 (${compte}).` : 'Connect\u00E9.', expire: 'Connexion expir\u00E9e, reconnecte-toi.' }[connexion];
  $('dropbox-connecte').hidden = connexion !== 'oui';
  $('dropbox-deconnecte').hidden = !dropbox.estConfigure() || connexion === 'oui';
}

// --- Export et synchronisation ---

async function synchroniser() {
  if (connexion !== 'oui' || !navigator.onLine) {
    await recharger();
    return false;
  }
  syncEnCours = true;
  $('etat-export').textContent = texteEtat();
  erreurSync = '';
  try {
    await dropbox.synchroniser();
    await dropbox.chercherCompte();
  } catch (erreur) {
    console.error(erreur);
    erreurSync = erreur instanceof TypeError ? 'Dropbox est injoignable' : erreur.message;
  }
  syncEnCours = false;
  await recharger();
  return !erreurSync && connexion === 'oui';
}

function telecharger(fichier) {
  const adresse = URL.createObjectURL(fichier);
  const lien = document.createElement('a');
  lien.href = adresse;
  lien.download = fichier.name;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 60000);
}

async function exporterFichier() {
  const maintenant = new Date();
  const secondes = String(maintenant.getSeconds()).padStart(2, '0');
  const nom = `trajets_${dateLocale(maintenant)}_${heureLocale(maintenant).replace(':', 'h')}m${secondes}.csv`;
  const fichier = new File([genererCsv(trajets)], nom, { type: 'text/csv' });
  // Sur iPhone, le partage permet de choisir "Enregistrer dans Fichiers".
  if (estIOS && navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier] });
    } catch (erreur) {
      if (erreur.name === 'AbortError') return;
      telecharger(fichier);
    }
  } else {
    telecharger(fichier);
  }
  await db.ecrireReglage('dernierExport', { moment: Date.now(), vers: 'fichier' });
  await recharger();
}

// Appelee apres chaque ajout, modification ou suppression.
async function exporterApresChangement() {
  await recharger();
  if (connexion === 'oui') await synchroniser();
  else if (exportAuto) await exporterFichier();
}

// --- Saisie d'un trajet ---

function ouvrirTrajet(trajet) {
  trajetOuvert = trajet;
  const formulaire = $('form-trajet');
  formulaire.reset();
  $('titre-trajet').textContent = trajet ? 'Modifier le trajet' : 'Nouveau trajet';
  $('supprimer').hidden = !trajet;
  // Un trajet importe peut depasser les limites du formulaire : elles s'adaptent.
  $('heures').max = Math.max(23, trajet ? Math.floor(trajet.duree / 60) : 0);
  $('date').max = trajet && trajet.date > dateLocale() ? trajet.date : dateLocale();
  $('date').value = trajet ? trajet.date : dateLocale();
  $('heure').value = trajet ? trajet.heure : heureLocale();
  if (trajet) {
    $('km').value = afficherKm(trajet.km);
    $('heures').value = Math.floor(trajet.duree / 60);
    $('minutes').value = trajet.duree % 60;
    $('description').value = trajet.description;
  }
  verifierSaisie();
  $('fenetre-trajet').showModal();
}

function dureeSaisie() {
  return Number($('heures').value) * 60 + Number($('minutes').value);
}

function verifierSaisie() {
  $('minutes').setCustomValidity(dureeSaisie() > 0 ? '' : 'Indique une dur\u00E9e d\u2019au moins 1 minute.');
  $('km').setCustomValidity($('km').value === '' || lireKm($('km').value) !== null ? '' : 'Indique une distance, par exemple 12,5.');
}

// Relie chaque message d'erreur a son champ pour les lecteurs d'ecran.
function annoncerErreurs() {
  for (const champ of $('form-trajet').querySelectorAll('[data-error]')) {
    const invalide = champ.matches(':user-invalid');
    champ.setAttribute('aria-invalid', String(invalide));
    if (invalide) champ.setAttribute('aria-describedby', champ.dataset.error);
    else champ.removeAttribute('aria-describedby');
  }
}

async function enregistrerSaisie(evenement) {
  evenement.preventDefault();
  const bouton = evenement.submitter || $('form-trajet').querySelector('[type="submit"]');
  if (bouton.disabled) return;
  bouton.disabled = true;
  try {
    await db.enregistrerTrajet(trajetOuvert && trajetOuvert.id, {
      date: $('date').value,
      heure: $('heure').value.slice(0, 5),
      km: lireKm($('km').value),
      duree: dureeSaisie(),
      description: nettoyer($('description').value),
    });
  } finally {
    bouton.disabled = false;
  }
  $('fenetre-trajet').close();
  afficherMessage(trajetOuvert ? 'Trajet modifi\u00E9.' : 'Trajet ajout\u00E9.');
  demanderStockagePersistant();
  await exporterApresChangement();
}

function demanderSuppression() {
  const t = trajetOuvert;
  $('detail-suppression').textContent = `${afficherKm(t.km)} km, le ${afficherDate(t.date)} \u00E0 ${t.heure}.`;
  $('fenetre-suppression').returnValue = '';
  $('fenetre-suppression').showModal();
}

async function terminerSuppression() {
  if ($('fenetre-suppression').returnValue !== 'supprimer') return;
  await db.supprimerTrajet(trajetOuvert.id);
  $('fenetre-trajet').close();
  afficherMessage('Trajet supprim\u00E9.');
  await exporterApresChangement();
}

// --- Reglages ---

async function changerDepart(valeur) {
  await db.ecrireDateDepart(valeur);
  await recharger();
  await synchroniser();
}

async function importer() {
  const champ = $('fichier-import');
  const fichier = champ.files[0];
  if (!fichier) return;
  const { trajets: lus, erreurs } = analyserCsv(decoder(await fichier.arrayBuffer()));
  champ.value = '';
  const { ajoutes, doublons } = await db.importerTrajets(lus);
  let bilan = `Import : ${ajoutes} ajout\u00E9(s), ${doublons} doublon(s) ignor\u00E9(s), ${erreurs.length} erreur(s)`;
  if (erreurs.length) bilan += `, ligne(s) ${erreurs.slice(0, 5).join(', ')}${erreurs.length > 5 ? '\u2026' : ''}`;
  afficherMessage(`${bilan}.`);
  await recharger();
  // Pas de telechargement ici : le fichier vient d'etre fourni.
  await synchroniser();
}

async function validerCode(evenement) {
  evenement.preventDefault();
  await dropbox.validerCodeManuel($('code').value.trim());
  $('code').value = '';
  $('connexion-code').open = false;
  await apresConnexion();
}

async function apresConnexion() {
  await recharger();
  const reussi = await synchroniser();
  afficherMessage(reussi ? 'Dropbox est connect\u00E9 et \u00E0 jour.' : 'Dropbox est connect\u00E9, mais la synchronisation a \u00E9chou\u00E9.');
}

async function demanderStockagePersistant() {
  if (!navigator.storage || !navigator.storage.persist) return;
  const accorde = await navigator.storage.persist();
  $('etat-stockage').textContent = accorde
    ? 'Stockage prot\u00E9g\u00E9 : le navigateur n\u2019effacera pas les trajets de lui-m\u00EAme.'
    : 'Stockage non garanti par le navigateur : garde Dropbox ou des exports CSV.';
}

// --- Demarrage ---

function brancher() {
  $('ajouter').addEventListener('click', () => ouvrirTrajet(null));
  $('historique').addEventListener('click', (e) => {
    const bouton = e.target.closest('button');
    const trajet = bouton && trajets.find((t) => t.id === bouton.dataset.id);
    if (trajet) ouvrirTrajet(trajet);
  });
  $('ouvrir-reglages').addEventListener('click', () => $('fenetre-reglages').showModal());
  for (const bouton of document.querySelectorAll('.fermer')) {
    bouton.addEventListener('click', () => bouton.closest('dialog').close());
  }

  const formulaire = $('form-trajet');
  formulaire.addEventListener('input', verifierSaisie);
  for (const type of ['input', 'focusout', 'change']) formulaire.addEventListener(type, annoncerErreurs);
  formulaire.addEventListener('invalid', () => setTimeout(annoncerErreurs), true);
  formulaire.addEventListener('submit', essayer(enregistrerSaisie));
  $('supprimer').addEventListener('click', demanderSuppression);
  $('fenetre-suppression').addEventListener('close', essayer(terminerSuppression));

  $('date-depart').addEventListener('change', essayer(() => changerDepart($('date-depart').value)));
  $('depart-auto').addEventListener('click', essayer(() => changerDepart('')));
  $('exporter').addEventListener('click', essayer(exporterFichier));
  $('export-auto').addEventListener('change', essayer(async () => {
    await db.ecrireReglage('exportAuto', $('export-auto').checked);
    await recharger();
  }));
  $('fichier-import').addEventListener('change', essayer(importer));

  $('connecter').addEventListener('click', essayer(dropbox.ouvrirConnexion));
  $('connexion-code').addEventListener('toggle', essayer(async () => {
    if ($('connexion-code').open) $('lien-code').href = await dropbox.preparerCodeManuel();
  }));
  $('form-code').addEventListener('submit', essayer(validerCode));
  $('synchroniser').addEventListener('click', essayer(async () => {
    if (await synchroniser()) afficherMessage('Synchronisation termin\u00E9e.');
    else afficherMessage(navigator.onLine ? `${erreurSync}.` : 'Hors ligne : envoi d\u00E8s le retour du r\u00E9seau.');
  }));
  $('deconnecter').addEventListener('click', essayer(async () => {
    await dropbox.deconnecter();
    erreurSync = '';
    await recharger();
    afficherMessage('Dropbox d\u00E9connect\u00E9. Tes trajets restent sur ce t\u00E9l\u00E9phone.');
  }));

  // Fusion a chaque retour dans l'application et au retour du reseau.
  document.addEventListener('visibilitychange', essayer(async () => {
    if (document.visibilityState === 'visible') await synchroniser();
  }));
  addEventListener('online', essayer(synchroniser));
  addEventListener('offline', essayer(recharger));
}

async function demarrer() {
  brancher();
  $('adresse-retour').textContent = dropbox.adresseRetour;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
  demanderStockagePersistant();
  await recharger();
  if (await dropbox.terminerConnexion()) await apresConnexion();
  else await synchroniser();
}

essayer(demarrer)();
