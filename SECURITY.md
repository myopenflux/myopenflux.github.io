# Sécurité

> **Brouillon préparé par un assistant IA, non validé juridiquement.** À faire relire par un juriste avant publication. Les points signalés « à confirmer » ou « à préciser avec le juriste » restent à trancher.

## Signaler une vulnérabilité
Merci de **ne pas** ouvrir d'Issue publique pour une faille de sécurité. Utilisez le signalement privé de GitHub (onglet « Security », « Report a vulnerability ») sur le dépôt officiel, ou par courriel à sebastienriviere.contact@gmail.com (objet : « Sécurité MyOpenFlux »). Indiquez la version, les étapes pour reproduire et l'impact.

## Ce que nous faisons
Nous accusons réception sous 7 jours, corrigeons selon la gravité, puis remercions la personne qui a signalé (si elle le souhaite) une fois le correctif publié.

## Périmètre
Le code de ce dépôt et le site officiel. Les failles des services tiers (YouTube, Vimeo, etc.) sont à signaler à ces services.

## Principes de conception
Application locale sans compte ni serveur ; politique de sécurité du contenu stricte ; lecteurs tiers dans des cadres isolés (`sandbox`) ; fichiers et flux importés validés avant usage.
