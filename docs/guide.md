# MyOpenFlux — guide détaillé

MyOpenFlux est un lecteur audio et vidéo multisource et un atelier de playlists, local-first (IndexedDB, PWA, sans compte).

## Démarrer

Avec Node.js 22.12 ou supérieur, depuis la racine du dépôt.

```bash
npm ci
npm run dev
```

Ouvrir l’adresse affichée par Vite. La page principale permet de créer une file de lecture avec des fichiers audio et vidéo par liens HTTPS directs, des vidéos YouTube, Vimeo ou TikTok, des publications Instagram, Facebook et X, des fichiers Google Drive ou Dropbox partagés et des playlists M3U. Le bouton « Choisir un fichier » ajoute aussi un audio ou une vidéo de l’appareil sans transfert. La file de lecture est temporaire. Dans « Mes playlists », enregistre un nom pour conserver l’ordre et l’option d’enchaînement. Les médias ajoutés depuis l’appareil sont copiés dans la base IndexedDB de ce navigateur, dans la limite de l’espace disponible. Cette copie reste utilisable si l’original est déplacé. Les liens distants restent des liens. Les playlists n’apparaissent pas dans un autre navigateur et peuvent disparaître si les données du site sont effacées. Les médias sont lus dans leur ordre d’ajout. Le contrôle « Enchaîner automatiquement » peut être désactivé. En cas de blocage, la lecture reste sur le média sélectionné et propose une reprise, le lien source ou le média suivant. L’entrée `/embed/` héberge le lecteur intégrable (voir « Intégrer le lecteur à un site »).

## Vérifier

```bash
npm run check
npx playwright install chromium
npm run test:e2e -- --project=chromium
```

`npm run check` lance le lint, le contrôle TypeScript, la compilation et les tests Node. Pour utiliser un Chromium déjà installé, définir `MOF_CHROMIUM_PATH` avant la recette. Le service worker est généré au build et se teste avec `npm run preview`. Après une première visite en ligne, il permet de rouvrir l’interface principale hors connexion. Les fichiers média de tiers restent chez leur hébergeur. En ligne, la page vient toujours du site ; le cache sert sans réseau ou si le site met plus de 3 secondes à répondre (`tests/update.spec.ts`).

## Organisation

- `apps/web` héberge l’entrée principale et le fichier HTML de l’Embed.
- `apps/embed` héberge l’application Embed.
- `packages/player/reference` contient le modèle de référence et ses tests.
- `packages/schemas` contient le format MOF, ses schémas et ses exemples.
- `packages/design` contient le kit graphique proposé, les polices et les tokens.
- [Licence MyOpenFlux 1.0](../LICENSE.md) (code accessible, non open source), [règles de contribution](../CONTRIBUTING.md) et [notices tierces](../THIRD_PARTY_NOTICES.md).

Le workflow GitHub exécute les vérifications. Le build statique est généré dans `dist/`.

Les tests de navigation lisent un fichier WAV généré par la recette et simulent les réponses des lecteurs tiers. YouTube est piloté avec les messages de son iframe, sans charger de script YouTube dans la page. La CI exécute la recette sur Chromium, Firefox, WebKit (moteur de Safari) et deux profils mobiles émulés ; le comportement des vrais lecteurs tiers dépend de leurs propres règles.

Vimeo accepte les URL vidéo standard, les liens d’intégration et les liens non répertoriés qui incluent leur identifiant privé. Le SDK Vimeo est chargé à la demande depuis le paquet de l’application, pas depuis un script tiers. Les tests simulent les réponses de l’iframe Vimeo tout en exécutant le SDK officiel.

Dans « Mes playlists », « Exporter » télécharge la dernière version enregistrée sous forme de sauvegarde privée MOF 1.0, avec une seule playlist. Le fichier contient les liens et les noms des médias, sans contenu binaire ni chemin local. « Importer un .mof » contrôle le document et crée une copie locale. Les fichiers locaux sont à rattacher depuis la file, puis à enregistrer. L’import de catalogues complets, les réglages de lecture et les métadonnées éditoriales étendues ne sont pas repris dans ce parcours. L’enchaînement automatique des playlists importées est désactivé à l’ouverture.

## Publier une playlist

Dans « Mes playlists », « Publier » prépare un fichier MOF public distinct de la sauvegarde privée. Les fichiers locaux et les liens sensibles détectés sont exclus. L’aperçu permet de vérifier les titres et les adresses qui seront publics.

1. Télécharge le fichier public et dépose-le sur un hébergement HTTPS. Utilise l’adresse finale du fichier, sans redirection ni authentification. Sur un autre domaine que le lecteur, l’hébergement doit autoriser la lecture depuis l’origine du lecteur avec l’en-tête Access-Control-Allow-Origin.
2. Colle cette adresse dans l’interface de publication. Elle vérifie que l’hébergeur renvoie bien la version attendue, puis produit une URL du lecteur de la forme /#/open?src=….
3. Réutilise la même adresse de fichier quand tu publies une mise à jour. Le lecteur revalide le fichier à chaque ouverture et demande un clic avant de charger un média.

Ce parcours ne déploie ni le lecteur ni les fichiers automatiquement. Le lien fabriqué en développement pointe sur localhost. Pour un lien à envoyer, génère-le depuis l’instance publique de MyOpenFlux.

### Envoyer un fichier public vers GitHub

Utilise un dépôt GitHub dédié à ton catalogue public, déjà cloné et configuré pour servir le dossier choisi en HTTPS. Depuis le dépôt de MyOpenFlux, lance la commande ci-dessous avec ton fichier public `.mof`, le chemin du clone local du catalogue et le dossier public relatif dans ce dépôt.

```bash
node tools/publish-mof.mjs "/chemin/playlist-ID.mof" "/chemin/du/catalogue" playlists
```

La simulation affiche la destination. Ajoute `--push` pour envoyer uniquement ce fichier à la branche GitHub correspondant à la branche active du clone. La commande conserve les fichiers, l’index et le commit courant du clone local. Elle refuse une destination occupée par une version différente de même révision ou par une version plus récente.

Après le déploiement de l’hébergement, vérifie l’adresse HTTPS du fichier dans MyOpenFlux. Utilise le même nom et le même dossier pour les mises à jour.

Pour surveiller ce fichier après avoir vérifié la destination, ajoute `--watch`. En simulation, chaque nouvelle version valide est annoncée dans le terminal. Avec `--watch --push`, la commande envoie la version actuelle et ses mises à jour vers la même destination. Enregistre le fichier public depuis Créer à son emplacement habituel. Le terminal doit rester ouvert et `Ctrl+C` arrête la surveillance.

Un fichier temporairement invalide ou un conflit Git bloque cet envoi. La surveillance reste active. Après avoir corrigé le problème, réenregistre le fichier ou relance la commande.

Pour surveiller plusieurs publications, crée un fichier local `publications.json`. Indique un fichier public, le clone du catalogue GitHub et le dossier distant pour chaque entrée. Les chemins relatifs sont calculés depuis le dossier du fichier JSON.

Dans Créer, le bouton « Préparer la synchronisation GitHub » peut générer ce fichier pour les playlists et médiathèques sélectionnées. Renseigne le dossier local où tu enregistres leurs fichiers publics et le clone GitHub qui sert de catalogue.

```json
{
  "publications": [
    { "file": "exports/playlist-ID.mof", "repository": "../catalogue", "folder": "playlists" },
    { "file": "exports/mediatheque-ID.mof", "repository": "../catalogue", "folder": "mediatheques" }
  ]
}
```

```bash
node tools/publish-mof.mjs --config "/chemin/publications.json" --watch
```

Cette commande surveille les fichiers listés et affiche les destinations en simulation. Ajoute `--push` pour activer l’envoi. La branche active de chaque clone au lancement fixe la destination. Si tu modifies le fichier de configuration, arrête puis relance la commande.

## Suivre une playlist

Depuis un lien de lecture, « Suivre » ajoute la playlist à « Playlists suivies » dans l’espace de ce navigateur. La liste enregistre son adresse publique, son identifiant et son dernier titre connu. À l’ouverture, le lecteur recharge le fichier et affiche la version en ligne. Si l’adresse a été réaffectée à une autre playlist, il signale le changement sans remplacer le suivi.

Le suivi fonctionne sans compte. Il est lié au site et au navigateur utilisés, sans synchronisation entre appareils, notification ni téléchargement hors ligne des médias.

## Ajouter depuis une page

Dans Paramètres, fais glisser « Ajouter à MyOpenFlux » dans ta barre de favoris. Sur la page d’un média, clique sur ce favori : MyOpenFlux s’ouvre avec le lien et le titre préremplis. Rien n’est ajouté tant que tu ne cliques pas sur « Ajouter à la file ». Le lien voyage après le « # » de l’adresse, il n’est donc pas envoyé à l’hébergeur de l’application.

## Où chercher ?

Dans « Ajouter », tape un nom puis choisis Radio Browser, Podverse, Apple Podcasts ou YouTube : le site s’ouvre dans un nouvel onglet avec ta recherche. Copie l’adresse de la page trouvée, reviens et clique sur « Coller ». Une radio, un épisode ou une vidéo s’ajoute aussitôt ; pour la page d’un podcast, choisis parmi ses 10 derniers épisodes. Le navigateur peut demander une autorisation ou afficher une bulle « Coller ». Le favori « Ajouter à MyOpenFlux » marche aussi depuis ces pages.

L’app n’interroge un de ces sites que lorsque tu ajoutes l’un de ses liens. Elle n’affiche aucune image venant d’eux.

## Vérifier les liens

Dans la file, « Vérifier les liens » demande à YouTube et Vimeo si chaque vidéo existe encore. Les médias introuvables, privés ou non intégrables sont listés, et tu choisis de les retirer ou non. Les autres sources et les blocages par pays ne sont pas vérifiés.

## Regarder plus tard

« Plus tard » enregistre un média depuis ta file de lecture ou une playlist partagée. Retrouve-le dans « Regarder plus tard » en ouvrant ton espace. Les liens web identiques d’une même source ne sont ajoutés qu’une fois. Un fichier local rattaché est conservé comme copie dans ce navigateur. La lecture ou la fin d’un média ne l’enlève pas de cette liste.

La liste est propre au navigateur et à l’adresse de MyOpenFlux utilisés. Elle ne synchronise ni la progression, ni les médias web entre appareils.

## Favoris et votes personnels

L’étoile enregistre ou retire un média des Favoris. Les deux votes du lecteur concernent le média sélectionné : cliquer une nouvelle fois sur le vote actif le retire. Un média peut être en favori quel que soit son vote. Les favoris et les votes restent propres à ce navigateur et à l’adresse de MyOpenFlux. Aucun de ces réglages ne figure dans les exports de playlist ni dans les partages publics.

## Organiser une playlist

« Organiser » ouvre la page Créer dans la file de lecture. Fais glisser la poignée d’un média pour le déplacer avant ou après un autre, ou utilise « Monter » et « Descendre ». Les titres sont modifiables dans la ligne : appuie sur Entrée ou quitte le champ pour valider, et sur Échap pour annuler la saisie.

« Terminer » ferme le mode d’organisation et conserve les changements dans la file. Enregistre ou mets à jour la playlist dans « Mes playlists » pour les conserver. Une playlist enregistrée qui comporte des changements en attente doit être mise à jour avant une nouvelle publication.

## Brouillon de la page Créer

La file en cours, ses titres, son ordre, le nom de la playlist et l’option d’enchaînement sont enregistrés automatiquement dans ce navigateur. Attends l’indication « Brouillon enregistré dans ce navigateur » avant de fermer l’onglet, surtout avec un fichier local. À la réouverture de ton espace, le dernier brouillon est restauré avec le lecteur à l’arrêt. Cette copie de travail ne se synchronise pas entre navigateurs.

« Mettre à jour la playlist » enregistre la version dans Mes playlists. Une version en ligne change uniquement quand tu republies son fichier public.

## Médiathèques personnelles

Crée une médiathèque depuis « Ma bibliothèque » (« Nouvelle médiathèque ») ou dans « Mes playlists », pour filtrer et classer tes playlists. Les playlists existantes non classées apparaissent dans Général. Une nouvelle playlist ou un import va dans la médiathèque sélectionnée. Depuis Toutes les playlists, la destination par défaut est Général.

La page partagée d’une médiathèque affiche sa description, son crédit et des couvertures recomposées à partir de tes couleurs, de ton logo et des noms. Ton image de couverture et les fiches de tes médias (description privée, mots-clés) restent dans ton navigateur : seule une sauvegarde les transporte.

« Copier le lien » crée un lien court : le contenu est chiffré dans ton navigateur, puis confié à is.gd, qui ne peut pas le lire. Dans un e-mail ou un document, le lien s’affiche sous le nom de la playlist ou de la médiathèque. Si is.gd ne répond pas, un lien plus long est copié à la place, avec les titres raccourcis s’il le faut. « Lien complet, sans is.gd » ne dépend d’aucun service. En développement (adresse locale), seul le lien complet est disponible.

Pour déplacer une playlist, change sa médiathèque dans sa ligne. Cette opération ne modifie ni son contenu ni sa version publique. Pour supprimer une playlist ou une médiathèque, ouvre son menu « ⋯ » dans « Ma bibliothèque » (ou dans Explorer pour une playlist). Si la médiathèque contient des playlists, tu choisis de les garder, elles passent alors dans Général, ou de les supprimer aussi. Leurs médias restent dans Explorer. Les playlists suivies restent dans leur propre section.

## Intégrer le lecteur à un site

Ouvre le lien de lecture d’une playlist publique et déplie « Intégrer sur un site ». Choisis le format (Compact, Console ou Galerie), le thème, la hauteur et les commandes visibles. Copie le code iFrame dans un bloc HTML de la page hôte, ou sélectionne le composant JavaScript si ton site autorise les scripts. Le format s’adapte à la largeur disponible. Pour une intégration ouverte à d’autres visiteurs, génère le code depuis une instance publique de MyOpenFlux.

L’iFrame recharge la playlist à sa même adresse et n’active une source audio ou vidéo qu’après une interaction. Elle ne contient pas la bibliothèque, la page Créer, les votes ni les favoris privés et ne requiert pas de stockage dans l’iFrame. Si la playlist est hébergée sur un autre domaine que le lecteur, son serveur doit autoriser la lecture par le lecteur (CORS). Chaque fournisseur média conserve ses propres règles d’intégration.
