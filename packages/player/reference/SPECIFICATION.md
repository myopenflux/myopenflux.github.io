# MyOpenFlux — Moteur universel et adaptateurs

**Version 1.0 — 18 décembre 2026** · Sébastien Rivière  
**Statut :** spécification de référence du moteur de lecture. Le modèle de file est testé hors ligne ; la disponibilité de chaque source dépend de son hébergeur.

## 1. Choix structurant

Le Player est un orchestrateur, pas un proxy de flux ni un décodeur universel. Le moteur commun détermine l'ordre, la session, l'état, les actions personnelles et les erreurs. Chaque source fournit son adaptateur de résolution, métadonnées et lecture, selon ses propres capacités et règles. Un catalogue .mof valide peut contenir un provider inconnu ; préserver la référence et proposer Ouvrir à la source. Le code des adaptateurs est livré par le projet et audité ; un fichier de configuration utilisateur ne télécharge ni n'exécute de code.

```mermaid
flowchart TD
  UI[Player et mini-lecteur] <--> CORE[Orchestrateur session unique]
  QUEUE[File MOF ordonnée par occurrence] --> CORE
  CORE --> REG[Registre adaptateurs]
  REG --> NATIVE[HTML audio et vidéo]
  REG --> EMBED[SDK ou iframe autorisé]
  REG --> LINK[Lien source / fallback]
  META[Résolution métadonnées et import] --> CAT[Catalogue IndexedDB]
  CAT --> QUEUE
  CORE --> LOCAL[Progression, historique, préférences locales]
```

Trois niveaux d'intégration :
1. **Natif** : contrôle HTMLMediaElement lorsque URL/format accessible ; local ou distant.
2. **Intégré** : widget officiel, commandes et événements réellement disponibles ; le fournisseur conserve son interface, branding, publicité et contrôles obligatoires.
3. **Lien** : métadonnées et action ouvrir la source ; une publication peut être intégrable visuellement sans communiquer d'événement de fin. Ne pas simuler de lecture.

## 2. Contrat TypeScript cible (à implémenter)

Le contrat proposé précise l'interface d'architecture existante. Les types média, source et occurrence proviennent de domain et du contrat MOF versionné.

```ts
type Capability =
 | 'play' | 'pause' | 'seek' | 'volume' | 'rate'
 | 'ended' | 'progress' | 'captions' | 'fullscreen'
 | 'pip' | 'backgroundAudio';
type ErrorKind =
 | 'restricted' | 'missing' | 'unsupported' | 'link-only'
 | 'network' | 'offline' | 'permission' | 'consent'
 | 'autoplay-blocked' | 'timeout' | 'unknown';
type SessionEvent =
 | { type: 'ready' | 'playing' | 'paused' | 'buffering' | 'ended' | 'autoplayBlocked' }
 | { type: 'time'; seconds: number; duration?: number }
 | { type: 'capabilities'; capabilities: Capability[] }
 | { type: 'error'; kind: ErrorKind; retryable: boolean };
interface AdapterContext {
  signal: AbortSignal;
  sessionId: string;
  // allowNetwork ne remplace ni consentement tiers, ni autorisations de média.
  allowNetwork: boolean;
  mount: HTMLElement;
  emit(event: SessionEvent): void;
}
interface PlayerAdapter {
  readonly provider: string;
  detect(url: URL): boolean;
  resolve(ref: MediaReference, signal: AbortSignal): Promise<ResolvedReference>;
  getCapabilities(ref: ResolvedReference): ReadonlySet<Capability>;
  create(ref: ResolvedReference, ctx: AdapterContext): Promise<PlayerSession>;
}
interface PlayerSession {
  play(): Promise<void>;
  pause?: () => Promise<void>;
  seek?: (seconds: number) => Promise<void>;
  setVolume?: (level: number) => Promise<void>;
  setRate?: (rate: number) => Promise<void>;
  dispose(): Promise<void>;
}
interface MetadataProvider {
  resolveMetadata(ref: MediaReference, signal: AbortSignal): Promise<MetadataResult>;
}
interface CollectionImporter {
  preview(ref: SourceReference, signal: AbortSignal): Promise<ImportPreview>;
}
```

ResolvedReference est éphémère : provider, ID natif, URL de lecture autorisée ou handle local, type, capacités présumées, expiration facultative. Une URL signée/éphémère n'est jamais sérialisée publiquement. Session dispose doit être idempotent : retirer écouteurs, timers, iframe/media node, révoquer Blob, annuler résolution et libérer ressources. Ne pas stocker jetons dans .mof, journal ou cache service worker.

Chaque adapter enregistre detect (match hostname exact ou sous-domaines explicitement autorisés ; PeerTube fédéré nécessite mécanisme de découverte validé), résolution, capacités et factory chargée à la demande. Détection locale sans réseau ; confirmer ensuite par API autorisée ou ouverture source. URL inconnue conservée en mode link. Importer des collections est distinct de lire une vidéo.

Les méthodes de lecture retournent résultat ou erreur typée ; le moteur ne passe en playing qu'après événement de lecture confirmé. Play bloqué par le navigateur ≠ média indisponible. Les limitations effectives prévalent sur les possibilités théoriques. Les durées et positions sont normalisées en secondes, volume 0–1, vitesse positive.

## 3. Orchestration de la session

États : idle, resolving, loading, ready, playing, paused, buffering, blocked-autoplay, unavailable, ended, switching, queue-ended, queue-exhausted. Séparer intention (lecture souhaitée) d'état réel (lecture confirmée). Moteur de production au-dessus du routeur, une session active, aucun remplacement à la navigation.

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> loading: sélection
  loading --> ready: adapter prêt
  ready --> playing: événement playing
  ready --> blocked_autoplay: lecture interdite
  blocked_autoplay --> playing: geste utilisateur
  playing --> paused: pause confirmée
  paused --> playing: reprise confirmée
  playing --> buffering: attente
  buffering --> playing: reprise
  playing --> ended: fin confirmée
  ended --> loading: suivant autorisé
  ended --> queue_ended: dernière entrée
  loading --> unavailable: erreur
  unavailable --> loading: réessayer ou sauter si autorisé
  unavailable --> queue_exhausted: aucun média restant
```

### Règles essentielles

- La file est composée d'occurrences distinctes, même si deux référencent le même média. L'état contient queue, occurrence courante, index, mode repeat, shuffle, intention, génération, capacités, temps, statut, erreurs, cache local. Shuffle stable pendant la session (ordre tiré une fois ; conserver original).
- Au changement : increment generationId, annuler ancienne résolution, disposer ancienne session et attendre nettoyage, mount la nouvelle uniquement si génération toujours en cours. Effect runner sérialisé ; si résolution ancienne arrive tard, disposer résultat sans montage actif. Ne pas empiler de lecteurs ou SDK. Les callbacks obsolètes sont ignorés.
- Persistance progression locale par mediaKey et occurrence en cours ; enregistrer toutes les 10 s maximum plus pause/fin/changement (intervalle proposé). Démarrer depuis position seulement si demandé/possible ; pas de seek forcé sur live.
- Auto-next sur événement de fin fiable (capacité ended), préférence lecture continue, visibilité, consentement et autorisation fournisseur/navigateur. Ne pas déduire une fin par comparaison position/durée ; pour un flux live ou widget sans événement, Suivant manuel.
- Auto-saut sur indisponibilité confirmée (restricted/missing/unsupported/link-only) seulement si préférence active ; auto-saut par défaut dans maquette mais désactivable, ne pas transformer une sélection sans intention de lecture en autoplay. Erreur offline/réseau temporaire, accès/consentement, timeout ou erreur inconnue : maintenir le média et proposer réessayer, source ou suivant. Pas de boucle sur un fournisseur inaccessible ou reprise bloquée.
- Budget d'échecs par occurrence : mémoriser les occurrences en échec, ne pas boucler indéfiniment, même si lecture très brève entre erreurs ; reset lors de nouvelle sélection explicite ou fin complète précédente. Repeat-one ne répète pas un échec.
- Si autoplay bloqué, garder le média suivant prêt avec action Lire ; ne pas le sauter, sans fausse lecture ni tentative infinie. Aucune lecture audible automatique pour première visite.
- Pause pendant chargement annule intention de lecture ; contrôler courses play/pause/mount : l'adapter doit appliquer la dernière intention, et la réception d'un événement inattendu après pause doit arrêter la session. Cette gestion asynchrone nécessite tests navigateur.
- File mise à jour en cours (playlist du créateur actualisée) : préserver occurrence courante et source de la session jusqu'à fin, recalculer prochaine occurrence selon nouveau catalogue ; signaler si celle-ci a été supprimée. Pas de montage automatique lors de revalidation catalogue.
- Repeat-one géré par moteur après fin, repeat-all par file, pas de configuration de boucle du widget masquant les événements de fin ; previous/next accessibles au clavier, commandes hôte exposées selon capacités.
- Multi-onglets : tenter coordination via BroadcastChannel/lock si possible ; pas de garantie inter-origine ni entre instances Embed indépendantes.

### UX de transition

Le bandeau titre/source reste stable ; la surface de lecture est remplacée sans flash artificiel, afficher miniature neutre et chargement (pas de promesse de préchargement SDK tiers). En cas de restriction afficher raison courte et actions Ouvrir la source, Suivant, Réessayer. Réinitialiser temps et commandes selon capacité réelle. Progression inconnue : ne pas afficher durée fictive. Pour live : badge Direct, pas de durée fixe. Quand une lecture intégrée n'est pas contrôlable, montrer contrôles natifs et bouton Suivant extérieur.

### Mini-player et règles fournisseur

La session persiste en mémoire y compris en pause, sans recréation à changement de page. Le conteneur vidéo reste monté et visible si le fournisseur l'exige. YouTube impose une taille minimale de lecteur et interdit recouvrement/masquage des éléments du Player ; respecter également les conditions de visibilité pour autoplay. Un mini-bandeau titre/pause/suivant ne suffit pas pour permettre la lecture continue d'un YouTube caché : adapter layout avec surface visible suffisamment grande, sinon suspendre le média et offrir Retour au lecteur. Pas de mode audio seul pour extraction vidéo YouTube. Media Session, PiP, arrière-plan et volume sont conditionnels par source, appareil et règles. Pas de contournement de publicité ni de restrictions.

## 4. Matrice de faisabilité documentée (à recetter)

Niveau A = API de lecture et événements exploitables sur contenu éligible. Niveau B = embed/lecture limitée ou nécessite permission et validation. Niveau C = lien externe sans contrôle fiable. Le niveau d'un lien concret est calculé à l'exécution ; colonne initiale = objectif, pas garantie.

| Source | Adaptateur / méthode | Événement de fin et contraintes | Cible |
|---|---|---|---|
| MP4, WebM, MP3/AAC/OGG/FLAC... | HTMLMediaElement, codecs canPlayType + test réel | ended ; formats/codec, accès, Range/seek, autoplay | A |
| Fichier local | Sélecteur fichier / handle + Blob URL révocable | ended si compatible ; repermission si besoin | A |
| YouTube | IFrame Player API | PlayerState.ENDED ; onAutoplayBlocked, restrictions embedding, viewport et visibilité, pub | A |
| Vimeo | SDK Player officiel | ended ; pas d'ended avec boucle, restrictions confidentialité/domaines | A |
| TikTok | Embed Player officiel postMessage | onStateChange=0, erreur autoplay documentée ; vidéos éligibles, pas toutes redirections/posts | A/B |
| PeerTube | Embed API, instance validée | playbackStatusUpdate/Change et ended selon version ; instances et accessibilité | A/B |
| Dailymotion | Player SDK Embed/Library Script | PLAYER_END après contenu et post-roll ; VIDEO_END ne doit pas servir à contourner publicité ; iframe simple sans événements SDK | A/B |
| Facebook | Embedded Video Player SDK / embed officiel | API de commandes/événements selon vidéo/SDK/permissions ; tester Reels et public | B |
| Instagram | oEmbed/public post embed selon disponibilité | Pas de contrat de fin vérifié ; Suivant manuel ; publication privée ou interdite → source | B/C |
| SoundCloud | Widget officiel | FINISH, notamment morceau fini ; collections à importer/contrôler selon API | A/B |
| Spotify | iFrame API | playback_started/update ; pas de notification de fin confirmée dans référence consultée ; restrictions compte/contenu | B |
| RSS podcast | Parser RSS + enclosure audio | HTMLMediaElement ended si fichier lisible ; RSS interorigine doit autoriser fetch ou import fichier/connecteur | A/B |
| Radio live / HLS | Audio/vidéo native si compatible ; adaptateur streaming autorisé si nécessaire | Pas de fin naturelle ; suivant manuel ; HLS/MSE selon navigateur, CORS et droit | B |
| Drive / OneDrive / Dropbox | Lien direct compatible ou résolution autorisée | Conditionné permission, redirection, codec, seek, politiques service ; URL preview ne garantit pas accès aux octets | B/C |
| Nextcloud/WebDAV/NAS/serveur HTTPS | URL directe ou connecteur autorisé | Selon codec, authentification, Range et accessibilité réseau ; pas de scan LAN | A/B/C |
| TED/autres plateformes | Intégration autorisée ou source | Fin non confirmée — manuel | B/C |
| URL générique / média inaccessible | Référence, titre et Ouvrir la source | Aucun événement ; ne pas simuler | C |

TikTok : distinction entre message légitime et message forgé via vérification event.origin, event.source == iframe.contentWindow, structure et session active ; targetOrigin exact. Ne pas utiliser wildcard indiscriminé. Pour liens courts, résolution de redirection uniquement avec mécanisme compatible et consentement ; sinon demander URL complète, sans navigation arbitraire.
Meta : les docs oEmbed consultées signalent une évolution d'accès tokenless aux contenus publics ; cela n'établit ni CORS effectif ni autorisation de lecture de toutes vidéos, ni contrôle de fin sur Instagram. Tester séparément oEmbed et SDK ; pas d'injection HTML tiers non contrôlée.
YouTube : accès IFrame et Data API distincts. Aucune clé Data API nécessaire pour le simple lecteur IFrame autorisé. Import liste de playlist via Data API playlistItems.list (clé API ou autorisation suivant usage, quotas, pagination) ; API publique ne veut pas dire sans credential. Ne pas distribuer de secret serveur ; clé navigateur seulement si prévue, restrictions d'origine/API/quota et politique fournisseur, ou connecteur facultatif. En l'absence de credential, coller des URL individuelles et utiliser import MOF, sans prétendre avoir importé playlist complète.
Cloud : OAuth éventuellement nécessaire pour lecture privée ; pas de token dans URL partagée, les destinataires autorisés doivent se connecter au fournisseur. Dropbox documente raw=1 pour rendu direct de certains liens ; cela ne prouve pas codec, Range ou disponibilité. Drive documente récupération blob et liens de téléchargement, mais sa page de partage n'est pas systématiquement une URL de streaming.

## 5. Ajout, import et normalisation des métadonnées

Entrée universelle :
1. Saisie individuelle/multiple ou fichier local. Détecter provider et nature (média, playlist/chaîne, feed, .mof, fichier, lien inconnu). Valider URL HTTPS exportable et cible explicite ; pas de scan automatique du réseau local.
2. Ajouter lien valide en local avant résolution distante, état « à vérifier » ; nom saisi ou titre provisoire explicite. Suggestions de source et choix de playlist création accessibles immédiatement.
3. Si accord, lancer resolveMetadata via API/oEmbed/RSS officielle compatible ; concurrence limitée (proposition 3), timeout, cache raisonnable, backoff en cas de quota, possibilité Annuler. Pas de scraping interdit et pas de demande massive silencieuse à la première visite.
4. Retourner titre source, auteur, durée, type, thumbnail/pochette, langue, date, ID externe quand disponible. Les champs absents restent absents. SourceMetadata séparé de editorialMetadata ; rafraîchissement ne détruit pas les choix utilisateur. Stocker URLs autorisées uniquement ; miniatures selon politique vie privée.
5. Nettoyage non destructif : espaces, entités, Unicode NFC, texte brut (pas HTML), conserver titre original ; pas de réécriture automatique imposée/IA obligatoire. Titres, police Space Grotesk/Inter et couleurs homogènes dans chrome MOF, pas dans DOM externe. Suggestions tags/catégorie/playlist par règles locales, confirmation. Pour doublon proposer réutiliser, ajouter occurrence, fusion guidée ; jamais écraser seul.
6. Import playlist externe : prévisualiser collection, nombre réellement récupéré/pagination, inaccessible/privé, doublons, choix de destination, confirmer transaction ; importer un instantané de références, pas télécharger les fichiers ni copier le catalogue privé. Toute référence éloignée demeure dépendante des droits d'accès. Une importation tronquée est clairement indiquée.
7. RSS : parser XML sans DTD/entités externes, taille max, enclosure/guid, MIME, extraire métadonnées texte, conserver doublon par ID ou enclosure, proposer recopie ou collection issue du flux. CORS non autorisé : import RSS local (fichier), lien d'épisode ou connecteur choisi, aucune requête via proxy public imposé.
8. MOF : valider schéma et règles métier du kit MOF avant accès réseau. En mode offline, enregistrement simple du lien et job de résolution ultérieure ; état visible.

Recherche de suggestions de nouvelles sources : index local en priorité ; provider de recherche distant opt-in, respect quotas/API et droits d'accès. Pas d'IA ni de clé de service nécessaire pour le flux principal.

## 6. Confidentialité, performances, conformité

- Un SDK tiers seulement au moment de la lecture ou résolution explicitement autorisée selon préférences ; désactiver préconnexion/préchargement par défaut. Les miniatures tierces peuvent elles-mêmes déclencher une requête ; afficher placeholder avant choix applicable.
- Contrôler domaines, schémas URL et redirections ; HTTPS public ; média local via Blob créé à l'initiative de l'utilisateur ; révocation URL Blob. Si liaison connecteur serveur, prévention SSRF et restrictions réseau ; pas de proxy universel exposé.
- Respect des player UI obligatoires, taille/visibilité, mentions, publicité, DRM, droits d'accès et autorisations. Éviter les scripts tiers non fiables ; si SDK officiel s'exécute dans document, isoler autant que possible dans contexte dédié, documenter risques ; aucune exécution via catalogue importé. CSP et Permissions Policy compatibles à tester.
- Limiter une session active, timers et listeners nettoyés ; lazy import SDK ; ne pas réutiliser arbitrairement widget contrôlé par fournisseur quand change de source. Cache des métadonnées autorisées et révalidation raisonnable, pas de stockage permanent des flux distants ni transcodage par défaut.
- Pas de télémétrie centralisée ; historique de lecture, progression, vote et favoris restent local. Les logs techniques expurgent les URLs avec secrets. Le contrôle utilisateur de confidentialité n'empêche pas la collecte du fournisseur une fois activé.
- Aucun vote public ni compte MyOpenFlux imposé. L'accès à un média protégé, un abonnement ou l'authentification fournisseur est séparé.

## 7. Kit de référence queue

L'archive MyOpenFlux_Player_Reference_v1.0.zip fournit un modèle pur de file JavaScript ES modules, sans dépendance, exécuté avec Node. Il retourne état et commandes abstraites mount/dispose/play/pause ; pas d'adapter réel, pas de DOM, pas d'appel API et pas de lecture. Le modèle traite les générations, erreurs, boucle, auto-next, auto-skip et blocage autoplay. Il ne couvre pas l'effect runner asynchrone, l'autorisation de sources, la coordination onglets, la modification live de file, shuffle, persistence ni UI : ces éléments sont à implémenter et tester. Les cases de ces fonctions figurent dans la recette ci-dessous. Le moteur de production restera TypeScript ; ce modèle constitue une référence vérifiable pour transposition, pas code final.

Commande : node --test player-model.test.mjs. Résultat : **21 tests réussis**, incluant génération obsolète, fin confirmée, blocage autoplay, lecture continue désactivée, indisponibilité autorisée/non autorisée, cas offline, arrêt file, deux occurrences d'un même média, replay, échecs en boucle, pause pendant chargement, non-autoplay d'une sélection et lecture brève avant échec.

## 8. Recette obligatoire sur sources réelles (complément de P01–P10)

| ID | Test à réaliser | Résultat requis |
|---|---|---|
| PL01 | MP3 → MP4 → YouTube → Vimeo → TikTok → MP3 autorisés | Enchaînement réel quand possible, geste explicite sinon, pas de double audio |
| PL02 | 10 changements rapides dont réponse tardive | Seule dernière session active ; callbacks et ressources nettoyés |
| PL03 | Pause pendant résolution puis retour Player | Pas de reprise indésirable ; mini conservé lorsque compatible |
| PL04 | Safari iOS autoplay interdit, iFrame cross-origin | Média suivant prêt, invitation Lire ; pas de saut |
| PL05 | Vidéo supprimée, privée, géobloquée, embed interdit | Motif si fourni, fallback source ; auto-saut si autorisé |
| PL06 | Réseau coupé, reprise, timeout | Pas de faux média supprimé ; réessayer possible ; progression cohérente |
| PL07 | Tous médias indisponibles, répétition tout/un | Aucun cycle infini ; état queue épuisée |
| PL08 | Lecture YouTube et navigation Studio/mobile/grands écrans | Visibilité/taille minimales et commandes officielles respectées ; suspendre si incompatibles |
| PL09 | SDK Dailymotion post-roll, TikTok, SoundCloud | Fin réellement signalée, pas de saut d'annonce ni messages falsifiés |
| PL10 | Instagram/Facebook/Spotify et embed non contrôlable | Niveau réel affiché, Suivant manuel si fin absente |
| PL11 | Podcast RSS CORS absent, XML hostile, feed importé | Import alternatif ; pas d'exécution ou entité externe |
| PL12 | Fichier local déplacé/permission révoquée | Réassocier sans perte de référence ; aucun upload |
| PL13 | Cloud preview, URL expirée, OAuth privé et permission refusée | Pas de secret public ; proposer source/réautorisation |
| PL14 | Seek, volume, vitesse, PiP, commandes système selon capacités | Commandes conditionnelles, pas de simulation |
| PL15 | File actualisée, média courant retiré, shuffle, repeat | Conserver session si possible ; ordre et suite corrects |
| PL16 | Import playlist source : pagination, quota, entrées privées | Aperçu exact et avertissement, transaction explicite |
| PL17 | Ajout offline, titre édité puis résolution metadata | Titre original conservé et éditorial non écrasé |
| PL18 | Vote/favori/plus tard, historique et reprise | Local, occurrence distincte et média partagé correctement |
| PL19 | Embed dans domaine tiers, mobile portrait/paysage | Utilisable, dimensions adaptées, restrictions iframe expliquées |
| PL20 | Aucune source activée, consentement refusé, export public | Aucun SDK/miniature tiers non autorisé ; aucun secret exporté |
| PL21 | Provider inconnu, lien court invalide | Référence conservée, ouverture source sûre, aucun code externe |
| PL22 | Sessions multi-onglets | Coordination si possible, limitations inter-instance documentées |

Tester Chromium, Firefox, WebKit/Playwright et appareils physiques iOS/Android, desktop et réseau réel (y compris connexion lente La Réunion). Pour chaque cas tenir registre : date, OS, navigateur et version, provider, type de contenu et URL autorisée de test, mode public/privé, capacité attendue, résultat, raison, workaround conforme, verdict. Aucune plateforme annoncée comme pleinement compatible avant preuves.

## 9. Ordre interne de réalisation (V1 + V2 public ensemble)

1. Cœur queue + effect runner, modèle de session au-dessus routeur, player controls, moteur erreurs/événements et persistence.
2. Adaptateur natif fichiers distants et locaux, RSS parser/import, tests formats ; fallback link.
3. YouTube, Vimeo, TikTok, PeerTube et Dailymotion via SDK autorisés ; tester transition, autoplay, règles de visibilité et publicité.
4. Facebook, Instagram, SoundCloud, Spotify, autres liens ; contrôle limité annoncé si nécessaire.
5. Cloud/serveur, résolution URL et connecteurs facultatifs ; import playlists, métadonnées et suggestions.
6. Mini-player responsive et accessibilité, Embed, offline, recette réelle et matrice finale. Toute capacité non réaliste passe par alternative/fallback explicite à arbitrer ; pas de release réduite imposée.

## 10. Références officielles consultées et à revalider

- HTMLMediaElement play : https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play ; ended : https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/ended_event
- YouTube IFrame API : https://developers.google.com/youtube/iframe_api_reference ; fonctionnalités minimales : https://developers.google.com/youtube/terms/required-minimum-functionality ; Data API : https://developers.google.com/youtube/data/getting-started ; playlistItems.list : https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list
- Vimeo Player SDK : https://github.com/vimeo/player.js/
- TikTok Embed Player : https://developers.tiktok.com/docs/en/embed-player
- PeerTube Embed API : https://docs.joinpeertube.org/api/embed-player
- Dailymotion : https://developers.dailymotion.com/docs/listen-to-player-events-web ; https://developers.dailymotion.com/v0/reference/web-sdk-player-events
- Facebook Embedded Video Player API : https://developers.facebook.com/docs/plugins/embedded-video-player/api ; Meta oEmbed : https://developers.facebook.com/docs/graph-api/reference/oembed-post/
- SoundCloud Widget API : https://developers.soundcloud.com/docs/api/html5-widget/
- Spotify iFrame API : https://developer.spotify.com/personal/documentation/embeds/references/iframe-api
- RSS podcast : https://podcasters.apple.com/support/823-podcast-requirements
- Drive : https://developers.google.com/workspace/drive/api/guides/manage-downloads ; Dropbox : https://help.dropbox.com/share/force-download
- Picture-in-Picture : https://developer.mozilla.org/en-US/docs/Web/API/Picture-in-Picture_API

**Points ouverts :** comportement en cas de coupure réseau temporaire, mini-lecteur vidéo pour les fournisseurs exigeants, ajout éventuel d'autres sources selon leurs conditions, cadence d'enregistrement de la progression.
