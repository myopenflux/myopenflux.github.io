# Composants tiers

Les fichiers Inter et Space Grotesk sont fournis avec leurs notices SIL Open Font License 1.1.

- [Inter](packages/design/fonts/Inter/OFL.txt)
- [Space Grotesk](packages/design/fonts/SpaceGrotesk/OFL.txt)

Les icônes de l’interface reprennent des tracés de [Lucide](https://lucide.dev), sous licence ISC (certains tracés issus de Feather, sous licence MIT). Ils sont intégrés dans `apps/web/src/Icon.tsx`.

Les dépendances npm sont listées dans le lockfile et conservent leurs licences respectives.

- [SDK Vimeo et ses dépendances MIT](apps/web/public/licenses/vimeo-sdk.txt)
- [Validation du format MOF et dépendances](apps/web/public/licenses/mof-validation.txt)
- [hls.js, lecture des flux HLS (.m3u8), licence Apache-2.0](apps/web/public/licenses/hls-js.txt) : chargé seulement quand un flux HLS est lu sur un navigateur qui ne le lit pas seul.
- [uqr, QR code du lien de partage, licence MIT](apps/web/public/licenses/uqr.txt)

## Audit des licences des dépendances de production (21 décembre 2026)

17 paquets : 13 sous licence MIT (dont uqr, ajouté ensuite), 2 Apache-2.0 (dont hls.js, ajouté ensuite), 1 BSD-3-Clause, et l'application elle-même. Aucune licence GPL ou AGPL. Outil utilisé : `license-checker-rseidelsohn --production --summary`. Cet état doit être régénéré après chaque changement de dépendance ; les dépendances de développement ne sont pas distribuées avec l'application.
