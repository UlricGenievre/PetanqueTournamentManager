# Tournoi de Pétanque

Application de gestion des tournois de pétanque du club, pensée d'abord pour les
**12 Heures de Pétanque de Montesquieu** : 8 parties chronométrées, barème de 10 points
réparti selon l'écart de score.

▶ **[Vidéo de prise en main](https://ulricgenievre.github.io/PetanqueTournamentManager/demo.webm)** (2 min) : réglage du tournoi et des terrains,
équipes, tirage, saisie des scores, terrains et classement.

- **Équipes** : saisie ou liste collée ; le club est déduit du nom (« VALCOMBE 2 » → VALCOMBE).
- **Tirage** de chaque partie : pas deux équipes du même club, pas de rencontre déjà jouée,
  et si possible pas deux équipes du même secteur (champ facultatif, ex. un département voisin) ;
  une équipe exempte (score forfaitaire réglable) si le nombre d'équipes est impair.
  À partir de la partie 2, les rencontres peuvent aussi suivre le classement du moment
  (1er contre 2e, 3e contre 4e… ; un adversaire interdit est sauté au profit du suivant au classement).
  Les rencontres restent modifiables à la main, avec contrôle des contraintes.
- **Terrains** : nombre de terrains réglable (30 par défaut, numérotés de 1 à n). Par défaut,
  les parties sont synchronisées : une partie démarre quand la précédente est finie, et chaque
  rencontre reçoit son terrain dès le tirage (s'il manque des terrains, les rencontres restantes
  attendent un terrain de leur partie). Sinon, les parties s'enchaînent sans attendre la fin de
  la précédente : une rencontre reçoit un terrain libre dès que ses deux équipes ont fini leur
  partie précédente. Dans les deux cas, un terrain ne se libère que lorsque le score de sa
  rencontre est saisi. Le terrain peut aussi être indiqué à
  la main, quand on sait qu'il est libre avant d'avoir le score. Des terrains peuvent être
  neutralisés pour tout le tournoi ou d'une partie à une autre ; les terrains sont
  redistribués à chaque modification (nombre, neutralisation, terrain indiqué à la main).
  L'onglet « Terrains » montre la rencontre en cours sur chaque terrain et signale les
  terrains neutralisés.
- **Scores** : on ne saisit que les scores ; points gagnés, différence et classement sont calculés.
- **Classement** en direct et après chaque partie (départage : points gagnés, points réalisés, différence).
- **Affichage public** : « Afficher sur un autre écran » (onglet Terrains) ouvre une fenêtre à placer
  sur un 2e écran, en plein écran ; elle suit le tournoi en direct et passe seule à la partie
  en cours, ou montre la partie choisie depuis l'onglet Terrains.
- **Impressions** : état des terrains, liste des rencontres, fiches de match à découper, classements, et une
  fiche par équipe (toutes les parties, la première déjà remplie) à compléter au fil du tournoi.
- **Export Excel** et sauvegarde dans un fichier `.json`.

## Utilisation

L'application est un **unique fichier `index.html`**, sans serveur ni connexion internet :

- **En ligne / installée** : depuis le site GitHub Pages, Edge ou Chrome proposent de
  l'installer (icône dans la barre d'adresse). Elle fonctionne ensuite hors ligne.
- **En local** : copier `index.html` sur le PC (ou une clé USB) et l'ouvrir par double-clic.

### Sauvegarde

Sous Edge et Chrome, le bouton « Mes tournois » permet de choisir un **dossier des tournois** :
chaque nouveau tournoi y a son fichier `.json`, réécrit à chaque modification, et la liste montre
tous les tournois du dossier (ouvrir, dupliquer). Si les données du navigateur sont effacées, il
suffit de choisir de nouveau ce dossier pour tout retrouver. Pour supprimer un tournoi, supprimer
son fichier. On peut aussi ouvrir ou enregistrer un fichier hors du dossier.

Le navigateur ne garde que le tournoi en cours, comme copie de secours. Si le fichier a été modifié
ailleurs (autre PC, dossier synchronisé), l'application demande quelle version garder.

Les autres navigateurs n'ont pas accès aux fichiers : ils proposent « Télécharger une sauvegarde »
et « Ouvrir une sauvegarde… ».

## Développement

Svelte 5 + TypeScript + Vite. La logique métier (barème, tirage, classement) est dans
`src/lib/core/`, sans dépendance au framework, et testée avec Vitest, notamment en rejouant
le tournoi 2025 extrait de l'ancien fichier Excel.

```sh
npm install
npm run dev      # serveur de développement
npm test         # tests unitaires
npm run check    # vérification des types
npm run build    # dist/index.html (+ manifest, service worker, icônes pour la PWA)
npm run icons    # régénère les icônes PNG
npm run demo     # régénère docs/demo.webm (avec npm run dev lancé à côté)
```

La vidéo est filmée avec Playwright : il faut d'abord installer son navigateur et son
ffmpeg (`npx playwright-core install chromium-headless-shell ffmpeg`, et sous Linux
`npx playwright-core install-deps chromium-headless-shell`).

Chaque push sur `main` déploie `dist/` sur GitHub Pages
(Settings → Pages → Source : « GitHub Actions »).
