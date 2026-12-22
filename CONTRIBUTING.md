# Contribuer à MyOpenFlux

MyOpenFlux est distribué sous la licence personnalisée décrite dans [LICENSE.md](LICENSE.md), qui est une licence de code accessible (source available) et non une licence open source. Les contributions sont les bienvenues dans le cadre ci-dessous.

## Avant de coder

1. **Ouvre d'abord une issue** pour toute fonctionnalité ou tout changement non trivial, et attends l'accord du Titulaire avant de passer du temps dessus. Les corrections de bogues évidentes et de fautes peuvent partir directement en PR.
2. Les bogues et idées simples vont dans les « Issues ». Ne publie jamais de secret, de jeton ou de donnée personnelle dans une issue ou une PR.
3. Une vulnérabilité ne se signale pas dans une issue publique : écris au Titulaire par son profil GitHub.

## Accord de contribution obligatoire

Chaque PR doit accepter l'[accord de contribution](CLA.md) en cochant la case prévue dans le modèle de PR. Il garantit au Titulaire le droit de commercialiser et de relicencier les contributions, ce qui est nécessaire au double régime de la licence. Tu conserves tes droits sur ta contribution. Une PR sans cette case cochée est fermée sans examen.

## Règles d'une bonne PR

- Une PR traite un seul sujet, avec une description claire de ce qui change et pourquoi.
- Elle passe `npm run check` et les tests e2e (`npm run test:e2e -- --project=chromium`) ; la CI exécute aussi Firefox, WebKit et mobile.
- Elle ajoute ou adapte les tests concernés, et le texte français de l'interface a son équivalent anglais (`apps/web/src/i18n/en.ts` : un test le vérifie).
- Pas de nouvelle dépendance sans justification, ni de dépendance sous licence AGPL, GPL ou équivalente, incompatible avec le double régime de la licence. Indique la licence de toute nouvelle dépendance.
- Pas de style en ligne ni de script en ligne (CSP stricte), pas de requête réseau ajoutée sans en discuter.
- Si une partie a été écrite avec un outil d'IA, dis-le dans la description et vérifie le résultat.

## Décision

Le Titulaire décide seul de fusionner ou non une PR. Un refus n'est pas un jugement sur ta personne : le projet garde une ligne volontairement étroite. Les PR inactives depuis 30 jours peuvent être fermées.
