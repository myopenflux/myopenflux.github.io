# MyOpenFlux — Politique de confidentialité (brouillon)

> **Brouillon préparé par un assistant IA, non validé juridiquement.** À faire relire par un juriste avant publication. Les points signalés « à confirmer » ou « à préciser avec le juriste » restent à trancher.

*Dernière mise à jour : 23 décembre 2026 (brouillon, avant publication)*

## En deux phrases
Vos playlists vous appartiennent. MyOpenFlux n'a pas de compte, pas de serveur applicatif et ne centralise ni vos médiathèques ni votre historique : tout est enregistré dans votre navigateur. Certaines connexions vers des services tiers (YouTube, Vimeo, etc.) ont lieu quand vous lisez leurs contenus, et MyOpenFlux n'en réalise aucun profilage publicitaire.

## 1. Qui est responsable
Éditeur et responsable du traitement pour le site officiel : Sébastien Rivière, à titre personnel. Contact : sebastienriviere.contact@gmail.com ou les « Issues » du dépôt officiel.

## 2. Données enregistrées dans votre navigateur
Ces données restent sur votre appareil (stockage du navigateur : IndexedDB et localStorage). MyOpenFlux ne les reçoit pas.
- vos playlists, médiathèques, favoris, votes, « regarder plus tard » ;
- votre historique de lecture (désactivable dans Paramètres) ;
- les fichiers audio ou vidéo que vous choisissez de garder ;
- vos réglages (thème, langue, vignettes, skins importés, etc.) et un brouillon de votre file.

**Effacement :** Paramètres, « Effacer toutes mes données » supprime tout ce qui précède, ainsi que le cache et le service worker de l'application. Vous pouvez aussi vider les données du site depuis votre navigateur.

**Presse-papiers :** il n'est lu que si vous cliquez sur « Coller ». Un lien web est ajouté ou placé dans le champ ; tout autre contenu est ignoré et n'est pas conservé.

## 3. Connexions vers des services tiers
Quand vous lisez un média, votre navigateur contacte directement le service concerné, qui peut voir votre adresse IP et, selon son fonctionnement, déposer ou lire ses propres cookies. Ces services appliquent leurs propres politiques :
- **YouTube** (lecteur intégré via `youtube-nocookie.com`) ;
- **Vimeo** (lecteur intégré, titre du média) ;
- **TikTok** (lecteur intégré) ;
- **PeerTube** (lecteur intégré de framatube.org, tilvids.com, video.blender.org ou diode.zone, partage pair à pair désactivé) ;
- **vérification des liens** : seulement si vous cliquez sur « Vérifier les liens », YouTube et Vimeo reçoivent l'adresse de chaque vidéo de la file et voient votre adresse IP ;
- **Google Drive** (lecteur intégré pour un fichier partagé) ;
- **liens directs et flux RSS** : l'hébergeur du fichier ou du flux que vous saisissez ;
- **miniatures de YouTube et Vimeo** : *désactivées par défaut*. Si vous activez cette option dans Paramètres, les images sont chargées depuis `i.ytimg.com` et `i.vimeocdn.com`, qui voient alors votre adresse IP ;
- **logo et image de fond d'une playlist ou d'une médiathèque partagée** : *désactivés par défaut*. Si vous les affichez (bouton sur la page partagée ou réglage dans Paramètres), les images sont chargées depuis le site de leur auteur, qui voit alors votre adresse IP ;
- **aperçu de votre propre logo ou image de fond** : quand vous saisissez l'adresse d'une image pour personnaliser un partage, elle est chargée depuis son site pour vous montrer le résultat ;
- **Radio Browser, Podverse et Apple Podcasts** : seulement si vous ajoutez l'adresse d'une page de l'un de ces sites. L'application demande alors à ce site (`all.api.radio-browser.info`, `api.podverse.fm` ou `itunes.apple.com`) l'audio de la page ; il reçoit l'identifiant de cette page et voit votre adresse IP ;
- **« Où chercher ? »** : chaque bouton ouvre un site externe (Radio Browser, Podverse, Apple Podcasts ou YouTube) dans un nouvel onglet. Le nom que vous avez saisi n'est transmis qu'au site choisi, au moment du clic ;
- **web radios et flux audio** : l'hébergeur du flux que vous écoutez ;
- **is.gd (liens courts)** : seulement si vous cliquez sur « Copier le lien » ou si vous ouvrez un lien court MyOpenFlux. Voir la section 4 ;
- **GitHub** : uniquement si vous publiez vous-même une playlist depuis votre propre compte.

Le lecteur d’un service n’est chargé que lorsqu’un média de ce service est sélectionné dans le lecteur. MyOpenFlux n'ajoute aucun outil de mesure d'audience ni de publicité.

## 4. Partage par lien
Un lien de partage contient une copie de la playlist ou de la médiathèque : titres, adresses des médias, couleurs, adresses du logo et du fond, et, pour une médiathèque, sa description et son crédit. Toute personne qui reçoit le lien peut lire et copier ce contenu. Vos fichiers, votre image de couverture, vos descriptions privées et mots-clés de médias, vos favoris et votre historique n'y figurent pas.

- **Lien complet** : tout le contenu est dans l'adresse, après le signe « # ». Votre navigateur ne transmet cette partie à aucun serveur.
- **Lien court** : le contenu est chiffré dans votre navigateur, puis confié à **is.gd**, un raccourcisseur d'adresses indépendant, hébergé au Royaume-Uni. La clé reste dans le lien que vous envoyez et n'est pas transmise à is.gd, qui ne peut donc pas lire le contenu. is.gd voit l'adresse IP de la personne qui crée le lien et de celles qui l'ouvrent, et peut conserver des statistiques. Un lien court ne peut être ni modifié ni supprimé. Politique d'is.gd : https://is.gd/privacy.php.

Pour ne pas utiliser is.gd, choisissez « Lien complet, sans is.gd ». Si is.gd ne répond pas, l'application copie d'elle-même un lien qui s'en passe.

## 5. Hébergement du site
Le site officiel est hébergé par GitHub Pages (GitHub, Inc.). Cet hébergeur peut enregistrer des journaux techniques (adresse IP, date, page demandée) selon sa propre politique : https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement.

## 6. Vos droits
Comme MyOpenFlux ne détient pas vos données, vous les consultez, exportez (fichier de sauvegarde) et supprimez vous-même depuis l'application. Cela ne supprime pas les liens déjà envoyés, ni les copies chiffrées confiées à is.gd. Pour toute question sur le site officiel : sebastienriviere.contact@gmail.com. Vous pouvez saisir la CNIL (www.cnil.fr) en cas de difficulté.

## 7. Mineurs
MyOpenFlux ne s'adresse pas spécifiquement aux enfants et ne collecte aucune donnée personnelle les concernant.

## 8. Modifications
Cette politique peut évoluer ; la version en vigueur est celle du dépôt officiel.
