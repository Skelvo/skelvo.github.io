# Bellecave, pièces auto à petit prix

- `index.html` : le site des garages (recherche, fiche, réservation, paiement au retrait).
- `equipe.html` : l'espace équipe (réservations, annonces avec photos, ventes, cagnotte).
- `config.js` : réglages. Tant que `base` est vide, le site est en mode essai avec des exemples.

## Ouvrir pour de vrai
1. Passer `base.sql` sur le projet Supabase (tout est préfixé `bcv_`).
2. Créer le compte de l'équipe dans Authentication, puis l'ajouter à `bcv_equipe` (dernière ligne de `base.sql`).
3. Compléter les passages surlignés de `conditions.html` et `mentions.html`, retirer leur encadré « Version de travail », et les faire valider.
4. Mettre `maquette` à `false` et effacer les pièces d'exemple (références EX-…).
5. Vérifier `config.js` : adresse du projet, clé publique, téléphone, adresse, horaires.
6. Retirer la ligne `noindex` de `index.html` pour apparaître sur Google.

## Une réservation, du début à la fin
1. Le garage envoie prénom, nom, garage, téléphone, et choisit le jour et l'heure de son passage (dans les 48 heures, aux horaires de `config.js`). La pièce n'est plus réservable par les autres.
2. L'équipe rappelle, puis touche « Rappelé, garder 48 h » dans l'espace équipe.
3. Après 48 heures, la ligne le signale. Rien n'est remis en vente tout seul : c'est l'équipe qui décide.
4. « Payée et remise » compte la vente et efface les coordonnées du garage.

## Les alertes sur téléphone
Sur iPhone : ouvrir `equipe.html` dans Safari, Partager, « Sur l'écran d'accueil », ouvrir l'appli, se connecter, puis « Activer les alertes ». Chaque membre le fait sur son téléphone. L'envoi passe par la fonction Supabase `bcv-alerte` (code dans `alerte/index.ts`) ; ses clés sont créées et gardées dans la base.

Les jours fériés sont fermés automatiquement ; les autres fermetures s'ajoutent dans `config.js` (`fermetures`). Si tout est fermé pendant 48 heures, le site propose le jour ouvert suivant. Le garage doit accepter le paiement en espèces pour réserver.

Le prix affiché est le prix à payer au comptoir. Si le prix d'origine est rempli, le site affiche la réduction. Les véhicules compatibles s'écrivent un par ligne.

## Quand on modifie un fichier .js ou .css

Augmenter le numéro `?v=…` partout (pages HTML et lignes `import`), sinon les visiteurs gardent l'ancienne version quelques minutes.
Les images du dossier `3d/` sont des rendus faits pour ce site, sans crédit à citer.

## Scan des codes-barres

`scan.js` lit le code avec l'appareil photo (`zxing.js`, bibliothèque ZXing, licence Apache 2.0), puis cherche sa référence dans la table `catalog` de Scanette, sans rien y écrire. La marque et le type sont déduits de la référence pour quelques familles connues. Scanette ne contient ni les véhicules ni les prix.

## Remplissage par Claude

Après un scan, ou avec le bouton « Remplir avec Claude », l'appli demande une fiche (`bcv_fiche`). La base réveille alors une tâche Claude, qui cherche la pièce sur internet et range le résultat dans `bcv_fiches`. Une référence n'est cherchée qu'une fois. Rien n'est publié sans relecture. La tâche a besoin du connecteur Supabase et d'un déclencheur API ; sa clé se colle une fois dans l'espace équipe et l'appli ne peut pas la relire.

`bcv_catalogue` est une copie des codes-barres de Scanette, faite le 1er janvier 2027. Elle sert quand Scanette ne répond pas.
