# MyOpenFlux

**Toutes tes sources, dans tes playlists.** Mélange YouTube, Vimeo, MP3, radios, tes fichiers et ton espace personnel (Google Drive, Dropbox, ton serveur) dans une même playlist, et range tes playlists en médiathèques.

**Partage-les, à tes couleurs.** Envoie une playlist par un simple lien, intègre-la à ton site web ou publie une médiathèque entière, avec ta couleur, ton logo et ton fond.

- **Pour toi :** toute ta musique, réunie même si elle vient de plusieurs plateformes.
- **Pour tes cours :** vidéos, podcasts et audios d'un module, au même endroit.
- **Pour ton équipe ou ton site :** un espace de ressources à ton image, que chacun peut suivre.

Sans compte et sans serveur : tes playlists restent dans ton navigateur tant que tu ne les partages pas.

Interface en français et en anglais, selon la langue de ton appareil. Installable comme application (PWA).

## Ce que tu peux faire

- Répéter, mélanger, programmer un minuteur d'arrêt ; un seul onglet lit à la fois.
- Composer une file de lecture avec des liens HTTPS, des fichiers de l'appareil, des playlists M3U ou des flux RSS/Atom (par fichier ou par lien, quand l'hébergeur l'autorise).
- Enregistrer des playlists et les classer dans des médiathèques, avec favoris, historique et reprise de lecture.
- Publier une playlist dans un fichier MOF 1.0, la partager par lien, la suivre, l'intégrer à un site avec le lecteur Embed.
- Sauvegarder et restaurer ton espace, dont un dossier de sauvegarde automatique.

Sources lues dans l'application : fichiers directs, YouTube, Vimeo, TikTok, Google Drive, Dropbox et quatre instances PeerTube (framatube.org, tilvids.com, video.blender.org, diode.zone). Instagram, Facebook, X et Dailymotion s'ouvrent à la source.

## Démarrer

Avec Node.js 22.12 ou supérieur :

```bash
npm ci
npm run dev
```

Ouvre l'adresse affichée par Vite. Pour vérifier le projet :

```bash
npm run check
npx playwright install chromium
npm run test:e2e -- --project=chromium
```

La CI exécute aussi la recette sur Firefox, WebKit et deux profils mobiles émulés. Le [guide détaillé](docs/guide.md) décrit la publication, le suivi, la page Créer et l'Embed.

## À faire

Lecteur Dailymotion intégré (il demande un lecteur configuré sur un compte partenaire et un script tiers), OneDrive, Nextcloud et autres connecteurs, relecture manuelle d'accessibilité (clavier, lecteur d'écran), déploiement public (GitHub Pages).

## Licence

MyOpenFlux est distribué sous la [licence MyOpenFlux 1.0](LICENSE.md) : code accessible, usage gratuit y compris professionnel, certaines exploitations commerciales réservées. Ce n'est pas une licence open source. Les contributions sont acceptées dans le cadre décrit dans [CONTRIBUTING.md](CONTRIBUTING.md), avec un [accord de contribution](CLA.md). Composants tiers : [notices](THIRD_PARTY_NOTICES.md).
