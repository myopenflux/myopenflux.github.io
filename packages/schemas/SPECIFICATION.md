# MyOpenFlux — Modèle de données et contrat d'échange MOF

**Version 1.0 — 18 décembre 2026**
Statut : spécification de référence du format MOF 1.0. Le schéma JSON et le validateur de référence sont exécutés sur les exemples du dossier `examples/`.

## 1. Principes

MyOpenFlux possède une base de travail relationnelle logique, physiquement stockée dans IndexedDB sur l'appareil, et un format de document indépendant, JSON UTF-8. Les médias eux-mêmes restent chez leur hébergeur ou sur l'appareil. Un fichier MOF contient des références, métadonnées, organisation et personnalisation, non des flux vidéo/audio.

- **Médiathèque** : univers cohérent contenant médias et playlists ; plusieurs possibles.
- **Playlist** : sélection ordonnée de références ou collection intelligente calculée par critères locaux.
- **Média** : unique élément catalogue, réutilisable dans plusieurs médiathèques et playlists.
- **Occurrence** : apparition d'un média dans une playlist, avec son propre identifiant ; autorise une répétition volontaire.
- **Interaction** : état personnel (favori, à voir/écouter plus tard, vote, masquage, position et état vu) indépendant du classement éditorial.
- **Médiathèque suivie** : référence distante et dernier document validé, en lecture seule. Copie : création d'une collection personnelle avec remappage et provenance.
- **Publication** : projection publique d'un périmètre choisi, révision indépendante et URL stable.
- **Thème** : tokens autorisés, couleurs, polices contrôlées, disposition.

```mermaid
erDiagram
  LIBRARY ||--o{ LIBRARY_MEDIA : regroupe
  MEDIA ||--o{ LIBRARY_MEDIA : reference
  LIBRARY ||--o{ PLAYLIST : contient
  PLAYLIST ||--o{ PLAYLIST_ITEM : ordonne
  MEDIA ||--o{ PLAYLIST_ITEM : reference
  LIBRARY ||--o{ PUBLICATION : publie
  FOLLOWED ||--o{ REMOTE_REVISION : conserve
```

Le vote et l'historique sont associés à une clé stable de média (pas à une occurrence particulière). Ils restent personnels et ne constituent pas une notation communautaire publique.

## 2. Modèle IndexedDB à implémenter

Nom proposé : myopenflux ; version de base 1 (entier de migration Dexie indépendant du schéma d'échange). Index Dexie indicatifs : clé primaire avant virgule, & unique, [a+b] composite ; champs supplémentaires stockés sans index. Toutes les clés sont stables, créées par UUID aléatoire. Index booléen ne pas utiliser directement : matérialiser index numérique 0/1 si mesure justifie. Les relations ne sont pas garanties automatiquement par IndexedDB : services métier et transactions les imposent.

| Store | Clés et index proposés | Champs / rôle |
|---|---|---|
| libraries | id, updatedAt, archivedAt | name, description, coverRef, themeId, visibility, createdAt, revision, archive |
| media | id, canonicalKey, sourceProvider, mediaType, updatedAt | source URL ou localRef, originalMetadata, editorialMetadata, duration, tags, availability, revision, archivedAt |
| libraryMedia | [libraryId+mediaId], libraryId, mediaId | addedAt, notesPrivate |
| playlists | id, libraryId, archivedAt | title, description, theme, mode, filterSpec, revision |
| playlistItems | id, playlistId, mediaId, [playlistId+position] | position entière, addedAt |
| interactions | mediaKey, updatedAt | favorite, watchLater, vote, hidden, seen, progressSeconds |
| history | id, mediaKey, startedAt | endedAt, position, outcome |
| followed | id, &[canonicalUrl+remoteLibraryId] | lastRevision, lastChecked, lastSuccess, status |
| remoteRevisions | [followId+revision], followId, fetchedAt | hash, manifest validé ; cache limité |
| publications | id, libraryId, state | targetRef, scope, revision, publishedRevision, lastSuccess, policy |
| themes | id | tokens typés, layout et fonts |
| settings | key | préférences locales typées |
| localHandles | refId | handle autorisé, nom affiché, état permission ; non exportable |
| jobs | id, [state+nextAttemptAt] | type, entityId, expectedRevision, attempts |
| backups | id, timestamp | status, révision, cible locale, empreinte |
| connectorConfigs | id, provider | type et référence de configuration non secrète ; autorisations/credentials hors fichiers MOF |

Chaque médiathèque possède une relation libraryMedia explicite, y compris les médias sans playlist. Toutes les occurrences d'une playlist doivent référencer un média membre de sa médiathèque. Une occurrence retirée n'efface ni média ni autres occurrences. Retirer un média d'une médiathèque doit aussi retirer les entrées concernées, avec aperçu si nécessaire ; suppression globale interdit les références pendantes et passe par corbeille/confirmation. Les objets archivés restent dans les sauvegardes personnelles, mais sont filtrés de la publication.

### Clés, données dérivées et intégrité

- ID réel généré localement (UUID), schéma d'échange accepte aussi identifiants textuels simples de 1 à 128 caractères pour interopérabilité et exemples. Portée de bibliothèque distante = URL canonique + ID bibliothèque ; identifiants de médias/playlists d'une publication groupée sont isolés par bibliothèque.
- canonicalKey = fournisseur + identifiant natif s'il est fiable, sinon URL d'origine normalisée prudemment (pas de suppression automatique des paramètres significatifs). Local = identifiant de référence propre à l'instance. Détection doublon non destructive. mediaKey sert aux interactions ; réassocier après import lorsque possible, sinon conserver état historique.
- Champs d'affichage : titre éditorial en priorité ; originalTitle préservé ; types audio/video/live/link/unknown. Durée en secondes, omise si inconnue ; dates UTC ISO 8601. URL originale préservée lorsque publiable, sans jeton ni secret. Provider ouvert à nouveaux noms ; adapter non reconnu = lien original, pas erreur d'import.
- Ordre de playlist = position dans la base ; sérialisation par tableau items ordonné. Chaque occurrence a un ID distinct, mais mediaId peut se répéter. Playlist intelligente garde filtre, aucun ordre manuel ; projection publique matérialise les résultats au moment de publier, sans révéler favoris, votes ou historique. Prévisualiser le contenu résultant avant confirmation.
- Vote -1 = Peu utile, 0 = neutre/non voté, +1 = Utile. Cumul public non prévu. Historique local et rétention configurable.
- Transitions de disponibilité : unknown, ready, restricted, unavailable, offline ; états transitoires du Player non exportés. Aucun succès de lecture présumé depuis un lien simplement valide.
- Les interactions d'un média distant peuvent exister sans présence dans la table média (ex. historique d'une collection suivie ou supprimée). Ce n'est pas une référence invalide.
- Toute écriture métier importante se fait en transaction (objet + relations + révision + publication en attente). Comparez révision attendue dans transactions pour éviter écrasement inter-onglets.
- Recherche par normalisation Unicode et index local sur titres/tags/source ; filtre langue, durée, type, statut et interactions. Champs indexés dérivés non normatifs. Les gros catalogues utiliseront pagination/virtualisation après mesure.

## 3. Contrat portable MOF v1.0

Un document JSON UTF-8, extension .mof ou .json. Content-Type application/json pour publication HTTP. Pas de binaire audio/vidéo intégré, pas de scripts, pas de format propriétaire opaque. Le contrat est indépendant du moteur et doit être documenté publiquement ; politique juridique d'usage des schémas/exemples à confirmer séparément de la licence commerciale du logiciel.

Toutes les familles partagent schemaVersion (constante "1.0"), kind, id de document, revision entière positive, updatedAt UTC. Les IDs de document et d'entités sont distincts : maintenir l'ID et incrémenter la révision pour chaque nouvelle projection du même partage. Copier un partage crée de nouveaux IDs et ne suit pas les mises à jour de la source.

| Kind | Contenu | Public ? |
|---|---|---|
| media | Un média, ses métadonnées et sa source | Oui, après contrôle |
| playlist | Playlist ordonnée + tous les médias référencés | Oui |
| library | Métadonnées de médiathèque + playlists + médias | Oui |
| bundle | Plusieurs bibliothèques complètes | Oui |
| personal-backup | Catalogue privé normalisé, playlists intelligentes, interactions, historique, suivis, thèmes et préférences exportables | **Non** |
| theme | Tokens de personnalisation | Oui si choisi |
| embed-config | URL publique, format compact/console/galerie, thème et contrôles | Oui |

Le schéma unique fourni distingue strictement ces sept variantes (oneOf par kind) avec additionalProperties:false sur objets définis. Schéma JSON Schema Draft 2020-12 : validation structurale, complétée par validation métier. La configuration publique ne doit jamais être traitée comme un backup complet.

### Identité visuelle partagée (`branding`)

Une playlist (`playlist`, `privatePlaylist`) ou une médiathèque (`library`) peut porter un objet facultatif `branding` :

| Champ | Contenu | Contrôle |
|---|---|---|
| accent | Couleur d'accent, `#rrggbb` | Motif hexadécimal strict |
| background | Couleur de fond, `#rrggbb` | Motif hexadécimal strict |
| effect | Habillage de la couleur de fond : `gradient` (dégradé) ou `plain` (uni) ; absent = lueur | Valeurs connues seulement |
| logoUrl | Adresse HTTPS d'un logo | Comme `coverUrl` : HTTPS, sans identifiants, sans paramètre d'accès sensible |
| backgroundUrl | Adresse HTTPS d'une image de fond | Idem |

MyOpenFlux n'héberge aucune de ces images. Le lecteur applique la couleur immédiatement (aucune requête) mais ne charge le logo et le fond qu'avec l'accord du destinataire, car l'hébergeur de l'image voit alors son adresse IP. Un document sans `branding` reste valide et inchangé.

Les couleurs du texte, des cartes et des bordures ne sont jamais transportées : le lecteur les calcule à partir de `background` et `accent` pour garder un contraste d'au moins 4,5:1 (`packages/sharing/src/skin.ts`).

### Fichier de skin importable

Petit fichier JSON (16 Kio maximum), indépendant du format MOF, que l'on modifie dans un éditeur de texte :

```json
{
  "format": "myopenflux-skin",
  "name": "Mon skin",
  "background": "#0b1026",
  "accent": "#8fa8ff",
  "effect": "glow"
}
```

`effect` vaut `glow` (par défaut), `gradient` ou `plain`. Aucun CSS, code, police ou adresse n'est lu.

Exemple public éditable :

```json
{
  "schemaVersion": "1.0",
  "kind": "playlist",
  "id": "partage-decouvertes",
  "revision": 2,
  "updatedAt": "2026-12-18T10:00:00Z",
  "playlist": {
    "id": "p1",
    "title": "Découvertes",
    "items": [
      {"id":"i1","mediaId":"m1"},
      {"id":"i2","mediaId":"m2"}
    ]
  },
  "media": [
    {"id":"m1","type":"video","title":"Vidéo fictive",
     "source":{"provider":"direct","url":"https://example.org/demo.mp4"}},
    {"id":"m2","type":"audio","title":"Audio fictif",
     "source":{"provider":"direct","url":"https://example.org/demo.mp3"}}
  ]
}
```

Les URLs d'exemples sont fictives, ne représentent pas des contenus vérifiés. Un format valide n'est pas une preuve de droit de diffusion, de disponibilité ou de lecture.

### Précisions sur le format de thème et Embed

Thème : mode dark/light/system, couleurs RGB hexadécimales, familles autorisées, rayon 0–24, disposition compacte/console/galerie. Pas de CSS ni de JS libre importé ; personnalisation élargie via ajouts versionnés de tokens. Le contraste reste contrôlé en UI. Embed : URL catalogue HTTPS, cible bibliothèque/playlist/média facultative, écran adaptatif ou dimensions proposées, options de fonctionnalités. L'attribution graphique ne dispense jamais des notices légales. Le contrôleur applique les capacités réelles et règles de licence.

### Sauvegarde privée et fichiers locaux

La sauvegarde exporte la **partie portable** des données : médias y compris localSource/fileRef et nom d'affichage, médiathèques, notes privées exportables, playlists manuelles/intelligentes, interactions, historique, abonnements, thèmes, réglages sélectionnés. Les fichiers vidéo/audio, handles, chemins absolus, autorisations, identifiants secrets, journaux opérationnels, caches et jobs ne sont pas inclus. À restauration, les fichiers locaux demandent réassociation, les suivis se rechargent et les cibles/capacités de publication nécessitent reconfiguration autorisée. Une sauvegarde contenant des notes ou historique reste sensible ; la conserver dans un espace privé, pas dans un dépôt public. L'export est en clair ; chiffrement d'archive optionnel ultérieur soumis à spécification, pas promis par v1.0.

## 4. Validation et politique d'import

1. Vérifier type et taille réellement lus, UTF-8, décompression bornée si supportée, profondeur max proposée 32 niveaux avant validation, rejeter clés dupliquées et constantes NaN/Infinity.
2. Lire version d'enveloppe sans tenter d'exécuter quoi que ce soit ; utiliser schéma local connu, jamais charger un schéma depuis URL fournie par le fichier.
3. Valider JSON Schema avec Ajv2020 et formats activés (ajv-formats) en production ; ne pas retirer automatiquement propriétés supplémentaires, ne pas coercer ou ajouter de valeurs au document hostile. Le validateur Python de référence est fourni pour les tests hors ligne.
4. Valider métier : unicité des IDs par périmètre, références résolues, appartenance playlist/médiathèque, occurrences, dates UTC, collections intelligentes, types source. Interdire secrets connus et identifiants user/password dans URL.
5. Contrôler et afficher le périmètre, prévisualiser source et confidentialité ; aucune ouverture réseau de lecteur/miniature avant politique de consentement. Un texte ou une URL non détectée comme sensible peut quand même contenir un secret : vérification explicite obligatoire avant publication.
6. Importer en transaction. Erreur → garder données existantes, diagnostic lisible ; tableau de résultats si import multiple.
7. Fusion : réconciliation par identifiants et comparaison de révision, proposer déduplication et résoudre conflits sans écrasement. Remplacement : sauvegarde préalable et confirmation. Copie de suivi : remapper IDs et conserver provenance locale, ne pas conserver contrôle distant.
8. Version inconnue plus récente : ne pas écraser, proposer mise à jour du logiciel. Version antérieure supportée : migration testée sur copie, pas de perte de champs.

Limites proposées : 10 MiB JSON UTF-8 et 100 000 entrées cumulées de tableaux (toutes collections et tags compris), profondeur 32, URL max 4 096 caractères, caractères de titre max 500, lien instantané max 1 800 caractères ; dimensions et limites à confirmer en tests réels. Le validateur de référence vérifie taille, tableaux et schéma, mais ne constitue pas un parseur durci contre consommation mémoire/profondeur avant parsing ; le contrôle de profondeur et de flux doit être réalisé dans le moteur définitif. Politique de sécurité v1.0 : HTTPS pour références exportées ; HTTP local éventuel et chemins LAN sont usages privés à gérer via couche locale/connector spécifique. Aucun chargement de schéma/URL dans les tests.

## 5. Projection publique et synchronisation

Les objets privés ne sont jamais sérialisés par simple dump IndexedDB. Construire la projection publique champ par champ : sélection bibliothèque/playlist/média → sélectionner seulement médias et métadonnées destinés à la diffusion → contrôler autorisations et URL → retirer notes privées, interactions, localHandles, config/credentials, chemins et URL secrètes → matérialiser playlist intelligente sélectionnée → valider références → aperçu → confirmation → publier.

Un média local non accessible au destinataire est exclu de la projection et signalé ; conserver l'occurrence localement. Option : l'utilisateur choisit lui-même une URL hébergée adéquate. Une URL non listée n'est pas une protection d'accès ; elle peut être relayée.

Le fichier maître de travail est le backup personnel ou une projection privée au niveau de la médiathèque selon cas, stocké dans un dossier choisi. La projection publique distincte porte le même ID de publication et une révision incrémentée. L'agent local/Git ou un connecteur autorisé transfère la nouvelle projection au même emplacement. Le destinataire suit le lien et récupère la version au prochain contrôle ; s'il y a échec, dernière version connue et statut explicite. Une révision identique avec contenu différent signale anomalie/conflit ; le hash canonique vérifie modification, pas authenticité. Recul de version volontaire passe par nouvelle révision publiée.

Pour ton second cerveau local et GitHub privé : ne jamais transformer automatiquement toute la base en document public ; mapping de champs et liste de sélections approuvées, répertoire public séparé. Exemple d'organisation :

```
Documents/MyOpenFlux/
  Mediatheques/    # sauvegardes de travail privées
  Sauvegardes/     # archives personnelles
  Exports/        # projections vérifiées
  Themes/
Depot-catalogue-public/
  culture-numerique.json
  marches-publics.json
```

L'application ne nécessite pas d'accès au dépôt privé. Le pipeline local choisit et publie le document public et conserve l'adresse stable.

## 6. Paquet livré et tests

Archive technique MyOpenFlux_MOF_Schemas_v1.0.zip :
- schemas/mof-1.0.schema.json — schéma exécutable autonome avec définitions locales.
- examples/ — 7 fichiers .mof fictifs, un par famille.
- tests/validate.py — validateur de référence Python (structure + intégrité et règles métier).
- tests/test_contract.py — suite de 18 tests.
- README.md — mise en œuvre et limites ; requirements.txt — dépendances de test.
- SPECIFICATION.md — copie de ce document.

Exécuter hors ligne après installation de la dépendance :
```bash
python -m pip install -r requirements.txt
python tests/validate.py examples/*.mof
python tests/test_contract.py
```

**Résultats au 18/12/2026 :** 7 exemples acceptés, 18 tests réussis, incluant URL invalide, secret explicite, identifiants dupliqués, référence pendante, date invalide, champs privés dans projection publique, répétition volontaire, incompatibilité de version, thème arbitraire, vote invalide et playlist intelligente incohérente. Les fixtures sont fictives et ne déclenchent aucune connexion réseau. Aucun test de lecture, performance navigateur, sécurité complète, migration réelle IndexedDB ou exécution Ajv/TypeScript n'a encore été réalisé. Cette suite est une fondation, non une qualification complète de production.

Références : JSON Schema Draft 2020-12 (https://json-schema.org/draft/2020-12/) ; Ajv (https://ajv.js.org/json-schema). Les règles de format doivent être effectivement activées ; leur présence seule dans la définition n'est pas une garantie d'application.

## 7. Décisions restant ouvertes

- Confirmations de limites de volume et cadence de synchronisation après benchmarking ; segmentation catalogue si nécessaire.
- Formaliser provenance locale, couverture locale portable éventuelle, extension des tokens de thème, sauvegarde chiffrée éventuelle, prise en charge HTTP local.
- Choix final de politique d'usage ouvert du schéma, indépendant de la licence logicielle personnalisée.

