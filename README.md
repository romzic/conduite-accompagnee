# Conduite accompagnée

Petite application pour suivre les kilomètres de conduite accompagnée. Elle s'installe sur le téléphone, fonctionne hors ligne et garde les trajets sur l'appareil. Dropbox est facultatif.

Ce dépôt ne contient que le code, jamais les trajets.

## 1. Mettre en ligne sur GitHub Pages

Avec un compte GitHub gratuit, le dépôt doit être public.

1. Ouvre les [réglages du dépôt](https://github.com/romzic/conduite-accompagnee/settings).
2. Tout en bas, dans **Danger Zone**, choisis **Change visibility**, puis **Change to public**, et confirme.
3. Ouvre la [page Pages](https://github.com/romzic/conduite-accompagnee/settings/pages).
4. Dans **Build and deployment**, règle **Source** sur **Deploy from a branch**.
5. Choisis la branche **main** et le dossier **/ (root)**, puis **Save**.
6. Attends une ou deux minutes, puis ouvre <https://romzic.github.io/conduite-accompagnee/>.

## 2. Installer sur les téléphones

### Android (Brave)

1. Ouvre <https://romzic.github.io/conduite-accompagnee/> dans Brave.
2. Ouvre le menu **⋮**, puis **Installer l'application** ou **Ajouter à l'écran d'accueil** (le nom varie selon la version).
3. Confirme, puis ouvre l'application depuis son icône.

Les trajets sont rangés dans Brave : effacer les données du site ou désinstaller Brave les efface aussi. Garde Dropbox ou des exports CSV.

### iPhone (Safari)

1. Ouvre <https://romzic.github.io/conduite-accompagnee/> dans Safari.
2. Touche le bouton **Partager** (sur iOS 26, il peut se trouver derrière les trois points).
3. Fais défiler, puis touche **Sur l'écran d'accueil**.
4. Laisse **Ouvrir comme app web** activé si l'option apparaît, puis touche **Ajouter**.
5. Ouvre l'application depuis son icône **avant** de saisir quoi que ce soit : ses données sont séparées de celles de Safari.

Supprimer l'icône peut effacer les trajets de ce téléphone.

## 3. Connecter Dropbox (facultatif)

### Créer l'application Dropbox (une seule fois)

1. Ouvre la [console Dropbox](https://www.dropbox.com/developers/apps), connecte-toi, puis touche **Create app**.
2. Choisis **Scoped access**, puis **App folder**.
3. Donne un nom, par exemple `conduite-` suivi d'un mot à toi (il doit être unique), puis **Create app**.
4. Dans l'onglet **Permissions**, coche les trois lignes suivantes, puis enregistre **avant** de connecter un téléphone :
   - `files.metadata.read`
   - `files.content.read`
   - `files.content.write`
5. Dans l'onglet **Settings**, sous **Redirect URIs**, ajoute exactement cette adresse, avec le `/` final :

   ```
   https://romzic.github.io/conduite-accompagnee/
   ```

6. Si **Allow public clients** apparaît, laisse-le sur **Allow**.
7. Copie l'**App key**. N'utilise jamais l'**App secret**.

L'application Dropbox peut rester en mode « Development ».

### Mettre la clé dans l'application

1. Ouvre [config.js](https://github.com/romzic/conduite-accompagnee/edit/main/config.js) sur GitHub.
2. Colle l'App key entre les deux apostrophes : `CLE_DROPBOX = 'ta_cle';`
3. Touche **Commit changes**.
4. Attends quelques minutes, puis ouvre l'application, ferme-la complètement et rouvre-la.

### Connecter chaque téléphone

1. Dans l'application installée, ouvre **Réglages**, puis touche **Connecter Dropbox**.
2. Connecte-toi au **même compte Dropbox** sur tous les téléphones et autorise l'accès.
3. Si le retour vers l'application échoue, ouvre **Connexion par code** et suis les deux étapes.

Les fichiers se trouvent dans Dropbox, dans le dossier **Applications** (ou **Apps**), puis celui de ton application :

- `trajets.csv` : pour Excel, réécrit à chaque changement. Le modifier ne change rien dans l'application.
- `sync.json` : sert à la synchronisation. Ne le modifie pas.

## 4. Export et import CSV

- Colonnes : date, heure, km, durée, description. Exemple : `31/01/2026;08:05;12,5;1:05;Trajet du soir`
- **Exporter maintenant** crée un fichier, même si Dropbox est connecté.
- **Importer un fichier CSV** ajoute les trajets absents. Un trajet dont les cinq colonnes sont identiques est ignoré.
- Les lignes qui commencent par `#` sont des commentaires.
- Importer une vieille sauvegarde fait revenir les trajets supprimés ou modifiés depuis.

## 5. Modifier l'application

Après tout changement de fichier (sauf `config.js`), augmente `VERSION` au début de `sw.js`. Les téléphones reçoivent la nouvelle version en ouvrant l'application deux fois. Les trajets sont conservés.
