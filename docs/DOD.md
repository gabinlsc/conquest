# Definition of Done — CONQUEST

Deux niveaux :

1. **Chaque changement** (PR) doit cocher la liste A avant d'être mergé.
2. **Le produit** est évalué contre la liste B. Chaque point indique son état et la preuve qui le justifie. ✅ fait et vérifié · ⚠️ fait en partie ou pas encore vérifié en conditions réelles · ❌ pas fait.

État au 2 décembre 2026.

## A. Pour chaque PR

- [ ] Branche `feature/…` → PR → CI verte → merge → branche supprimée. Aucune trace d'outil tiers dans l'historique.
- [ ] La CI passe :
  - `pnpm audit --prod` : aucune vulnérabilité haute ;
  - format, lint typé, typecheck (e2e compris) ;
  - tests unitaires et d'intégration avec un vrai PostGIS et un vrai Redis, seuils de couverture tenus ;
  - build ;
  - build des images Docker ;
  - validation des fichiers compose ;
  - nginx `-t` ;
  - shellcheck ;
  - e2e Chromium : aucune violation CSP ou WCAG grave tolérée.
- [ ] Toute règle de jeu vit dans `@conquest/shared` (fonction pure, testée). Le serveur fait foi, le client affiche.
- [ ] Toute écriture concurrente est atomique ou verrouillée, et idempotente au rejeu (réponse perdue, panne Redis).
- [ ] Une nouvelle donnée personnelle a une base légale, une durée de conservation, et figure dans l'export, la suppression et `/confidentialite`.
- [ ] Le changement visible par le joueur est vérifié dans un vrai navigateur (ordinateur et téléphone).
- [ ] README, règles (`/regles`) et ce document sont à jour.

## B. Le produit

### Jeu

| Point                                                                                           | État | Preuve                                                                                                       |
| ----------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| Règles écrites, accessibles en jeu                                                              | ✅   | `/regles`, générée depuis les constantes partagées                                                           |
| Choix stratégiques : front et ravitaillement, énergie, cible, épreuve                           | ✅   | `progression.ts` + tests d'intégration (zones 100/50/25 %)                                                   |
| Progression individuelle : XP, niveaux, missions du jour                                        | ✅   | `progression.integration.test.ts` (idempotence, double réclamation)                                          |
| Objectifs collectifs : saisons, classements joueurs, nations et clans, classement games.glsc.fr | ✅   | `season.integration.test.ts`, sonde des classements testée                                                   |
| Trois épreuves de 30 s, validées par le serveur                                                 | ✅   | tests des mini-jeux ; e2e d'une vraie partie                                                                 |
| Équilibrage (600/1 500 km, 3 min/point, XP)                                                     | ⚠️   | valeurs raisonnées mais pas encore confrontées à de vrais joueurs ; constantes centralisées pour les ajuster |
| Vie de la carte avec peu de joueurs                                                             | ✅   | bots d'animation, en pause au-delà de 20 connectés                                                           |

### Fiabilité et cohérence

| Point                                                                | État | Preuve                                                                                                                                       |
| -------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Capture atomique (Lua) identique à la règle TS                       | ✅   | test différentiel aléatoire                                                                                                                  |
| Idempotence : influence, points, XP, résultats, événements           | ✅   | tests de rejeu                                                                                                                               |
| Mode dégradé si Redis tombe, rattrapage au retour                    | ✅   | test d'intégration                                                                                                                           |
| Arrêt propre, healthchecks, redémarrage auto, erreurs non rattrapées | ✅   | `index.ts`, Dockerfiles                                                                                                                      |
| Sauvegardes quotidiennes vérifiées, restauration                     | ✅   | `infra/backup`, restauration testée contre un vrai Postgres (Docker simulé)                                                                  |
| Sauvegarde hors du serveur                                           | ⚠️   | prise en charge (`BACKUP_REMOTE`, rsync par SSH) mais **à configurer** : sans elle, une panne du disque du VPS emporte aussi les sauvegardes |
| Premier déploiement réel (images, certbot, OAuth)                    | ⚠️   | images construites en CI, nginx et certbot testés en local ; jamais lancés sur le VPS                                                        |

### Sécurité et triche

| Point                                                                           | État | Preuve                                                      |
| ------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------- |
| Serveur autoritaire : le client n'envoie que ses actions                        | ✅   | seeds HMAC, scoring serveur, quiz sans réponses côté client |
| Anti-triche statistique, shadow ban, revue                                      | ✅   | `anticheat`, commande `deploy.sh anticheat`                 |
| Séquence de l'épreuve Mémoire lisible par un bot                                | ⚠️   | limite connue : seuls les contrôles de rythme la freinent   |
| Sessions : jeton haché, HttpOnly, SameSite, contrôle d'Origin, limites de débit | ✅   | tests auth                                                  |
| CSP stricte et en-têtes de sécurité                                             | ✅   | e2e : zéro violation                                        |
| Dépendances sans vulnérabilité haute                                            | ✅   | `pnpm audit` bloquant en CI                                 |
| Aucun secret dans le dépôt                                                      | ✅   | GitGuardian, `.env` généré sur le serveur                   |

### Qualité et tests

| Point                                                       | État | Preuve                                                                                                                                                      |
| ----------------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict, ESLint typé, Prettier                    | ✅   | CI                                                                                                                                                          |
| Tests unitaires et d'intégration (104 + 151)                | ✅   | couverture : shared 99 % des lignes, server 95 % ; seuils en CI                                                                                             |
| Tests de bout en bout (12, dont téléphone et accessibilité) | ✅   | job `e2e`                                                                                                                                                   |
| Tests unitaires des composants React                        | ❌   | couverts par l'e2e uniquement                                                                                                                               |
| Charge : 1 000 sockets, 300 parties                         | ⚠️   | 0 erreur, soumission p95 ≈ 100 ms, boucle serveur < 10 ms ; latence de diffusion en rafale ≈ 3,5 s sur la machine de test partagée. À re-mesurer sur le VPS |

### Accessibilité et appareils

| Point                                        | État | Preuve                                                                          |
| -------------------------------------------- | ---- | ------------------------------------------------------------------------------- |
| WCAG 2.1 A/AA : aucune violation grave (axe) | ✅   | `e2e/a11y.spec.ts` : accueil, carte, progression, règles, pages légales         |
| Téléphone : pas de défilement horizontal     | ✅   | `e2e/mobile.spec.ts` (bug trouvé et corrigé)                                    |
| Épreuve Réflexes jouable sans souris         | ⚠️   | par nature au pointeur ou au doigt ; Quiz et Mémoire se jouent avec des boutons |

### Données personnelles (RGPD)

| Point                                                                           | État | Preuve                                                                                |
| ------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------- |
| Export JSON, suppression complète du compte                                     | ✅   | `account.integration.test.ts` + e2e                                                   |
| Conservation limitée (anti-triche 90 j, invités 30 j, rotation des journaux)    | ✅   | `purgePersonalData`, compose                                                          |
| Politique de confidentialité, mentions légales, cookies strictement nécessaires | ✅   | `/confidentialite`, `/mentions-legales`                                               |
| Coordonnées de l'éditeur (LCEN)                                                 | ⚠️   | nom et e-mail publiés ; à compléter par l'éditeur si une adresse ou un SIRET s'impose |
| Signalement d'un pseudo injurieux en jeu                                        | ⚠️   | par e-mail seulement ; pas de bouton de signalement                                   |

### Exploitation

| Point                                                              | État | Preuve                                           |
| ------------------------------------------------------------------ | ---- | ------------------------------------------------ |
| Déploiement en une commande, idempotent, intégré au nginx existant | ✅   | `deploy.sh` (ports libres, IPv6, rollback nginx) |
| Métriques Prometheus, Grafana facultatif, journaux JSON            | ✅   | `/metrics`, `docker-compose.monitoring.yml`      |
| Sonde externe et alerte                                            | ✅   | status.glsc.fr surveille `/api/health`           |
| Alertes sur les métriques (erreurs, retard, Redis)                 | ❌   | Prometheus collecte, aucune règle d'alerte       |
| Documentation : README, OAuth, règles, DoD                         | ✅   | `README.md`, `docs/`                             |

## Prochaines priorités

1. Premier déploiement réel, puis test de charge depuis une autre machine.
2. Configurer `BACKUP_REMOTE` (copie des sauvegardes hors du VPS).
3. Règles d'alerte Prometheus (taux d'erreur, retard de diffusion, Redis indisponible).
4. Équilibrage avec les premiers joueurs : distances, énergie, XP.
5. Bouton de signalement des pseudos.
