# CONQUEST

Jeu de conquête de territoire massivement multijoueur : une carte du monde partagée en temps réel, des villes à capturer via des mini-jeux de 30 secondes.

## Stack

Next.js (App Router) · MapLibre GL · Tailwind · Fastify · Socket.IO · PostgreSQL/PostGIS · Redis · Caddy · Docker Compose.

## Structure

```
apps/web         Front Next.js
apps/server      API Fastify (+ temps réel à partir de la phase 4)
packages/shared  Types, schémas zod et règles partagés client/serveur
infra/           Caddyfile, init SQL
deploy.sh        Déploiement VPS en une commande
```

## Développement local

Prérequis : Node 22, pnpm 10, Docker.

```bash
cp .env.example .env
pnpm install
pnpm infra:up      # Postgres + Redis sur localhost
pnpm --filter @conquest/shared build
pnpm import:geonames   # ~34 000 villes, idempotent (relançable sans perte)
pnpm dev           # web :3000, server :3001
```

Vérifications : `pnpm ci` (format, lint, build, typecheck, tests).

## Déploiement (VPS Ubuntu/Debian)

Le DNS du domaine doit pointer vers le serveur.

```bash
curl -fsSL https://raw.githubusercontent.com/gabinlsc/conquest/main/deploy.sh \
  | sudo DOMAIN=conquest.glsc.fr bash
```

Idempotent : la même commande met à jour. Les secrets sont générés dans `/opt/conquest/.env` et conservés entre les mises à jour.

**Deux modes de reverse proxy, choisis automatiquement :**

- **Caddy intégré** (machine « vierge ») : HTTPS automatique, rien d'autre à faire.
- **nginx de la machine** (si nginx occupe déjà les ports 80/443, par exemple pour d'autres sites) : le script **ne coupe rien**. Il ajoute un fichier de configuration dédié à ton domaine (`/etc/nginx/sites-available/conquest-<domaine>.conf`), obtient le certificat Let's Encrypt avec certbot (renouvellement automatique, rechargement de nginx inclus), teste la configuration avec `nginx -t` avant de recharger et **annule ses changements en cas d'erreur**. Les conteneurs n'écoutent alors que sur `127.0.0.1` (ports 3100 et 3101). Particularités gérées : WebSocket Socket.IO, compression du GeoJSON, `/metrics` masqué, `X-Forwarded-For` écrasé par l'IP réelle (sinon un client pourrait contourner les limites de débit), IPv6 uniquement si la machine le supporte, syntaxe HTTP/2 selon la version de nginx. Prérequis : l'enregistrement DNS A du domaine doit pointer vers le serveur.
- Forcer un mode : `PROXY=nginx` ou `PROXY=caddy` ; e-mail de contact pour Let's Encrypt : `ACME_EMAIL=toi@exemple.fr`.

## Règles du jeu : front, énergie, progression

Règles pures et testées dans `packages/shared/src/progression.ts` ; le serveur fait foi, le client les affiche.

- **Ravitaillement (front)** : une attaque vaut 100 % de son influence dans son pays, sur les villes de sa faction et jusqu'à 600 km d'une ville tenue par sa faction ; 50 % jusqu'à 1 500 km ; 25 % au-delà. Le front avance ville après ville : prendre une ville proche rapproche les suivantes. Le ravitaillement est figé au lancement de la partie et affiché sur la fiche de la ville (`GET /api/supply/:cityId`).
- **Énergie** : une attaque coûte 1 point (même abandonnée : relancer pour changer d'épreuve se paie). Un point revient toutes les 3 minutes, réserve de 20 (+1 tous les deux niveaux, max 40). La recharge est calculée à la lecture : aucune tâche de fond.
- **Expérience** : 1 à 10 XP selon la performance, +10 à 30 si la ville tombe. Niveau n à 20 × n × (n − 1) XP. Attribuée une seule fois par attaque, même rejouée après une panne.
- **Missions du jour** : 3 missions par joueur, tirées de façon déterministe (joueur, jour) — rien à stocker hormis les réclamations. Progression recalculée depuis les attaques du jour (minuit heure de Paris). Réclamer : XP + 5 d'énergie (au-delà du maximum). API : `GET /api/progress`, `POST /api/progress/missions/:id/claim`.

## Profils et classements de glsc.fr

CONQUEST fait partie des jeux de [games.glsc.fr](https://games.glsc.fr) (+4, Le Président, Petit Bac, Vortex) :

- **Même profil partout** : le service de profils de glsc.fr pose un cookie `glsc_sid` sur `*.glsc.fr`. À chaque `GET /api/me`, le serveur le transmet (lui seul, jamais sa propre session) au service de profils sur le réseau interne (`PROFILES_URL`, `POST /identify`). Si le joueur est connecté à son profil, il l'est aussi sur CONQUEST, sans rien faire : nouveau compte au pseudo du profil, ou compte invité / Google / Discord existant auquel le profil est lié (progression conservée). Le pseudo suit celui du profil ; un invité ne peut pas prendre le pseudo d'un profil. Service absent ou en panne : tout le monde joue normalement, en invité.
- **Classement commun** : chaque attaque appliquée ajoute une ligne à `RESULTS_FILE` (JSONL, format commun des jeux : `{v, t, game: "conquest", mode, players: [{name, pid?, bot, rank, won, score}]}`), une seule fois même si l'attaque est rejouée après une panne. `won` = la ville est tombée. Les bots et les invités au pseudo tiré au hasard n'y figurent pas. La sonde de admin.glsc.fr lit ce fichier pour les classements, les succès et les fiches de profil de games.glsc.fr.
- **Déploiement** : si les jeux de glsc.fr tournent sur la même machine (réseau Docker `glsc-games_default`), `deploy.sh` ajoute `docker-compose.glsc.yml` : le serveur rejoint ce réseau et écrit dans `/var/lib/glsc-games/conquest/results.jsonl`. `GLSC_GAMES=0` pour s'en passer.

## Exploitation : sauvegardes, sécurité, données personnelles

- **Sauvegardes** : chaque nuit à 3 h 17 (cron installé par `deploy.sh`), dump compressé de Postgres vérifié (`pg_restore --list`) puis gardé 14 jours dans `/var/backups/conquest`. Redis n'est pas sauvegardé : il se reconstruit depuis Postgres. Commandes : `… | sudo bash -s -- backup` (immédiate), `backups` (liste), `restore <fichier>` (arrête le serveur, sauvegarde l'état actuel, restaure, vide Redis, redémarre). Copie hors du serveur : `… | sudo bash -s -- env BACKUP_REMOTE=utilisateur@machine:/chemin` (rsync par SSH après chaque sauvegarde ; la clé SSH de root doit être autorisée sur la machine distante).
- **En-têtes de sécurité** : CSP stricte (uniquement ce site, plus les avatars Google/Discord), `X-Frame-Options: DENY`, `Permissions-Policy`, HSTS au niveau du proxy. Vérifiée dans un vrai navigateur : carte, WebSocket et épreuves sans aucune violation.
- **Dépendances** : `pnpm audit --prod --audit-level high` bloque la CI ; correctifs imposés par `overrides` dans `pnpm-workspace.yaml` si besoin.
- **Robustesse** : rotation des journaux Docker (3 × 10 Mo par service), healthchecks, arrêt propre (vidange Redis → Postgres), promesse rejetée journalisée, exception non rattrapée → arrêt et redémarrage par Docker.
- **RGPD** : export (`GET /api/me/export`) et suppression du compte (`DELETE /api/me`) depuis le menu du compte ; données anti-triche effacées après 90 jours, invités inaccessibles supprimés après 30 jours ; pages `/confidentialite` et `/mentions-legales`.

## Données & API (phase 1)

- Villes : GeoNames `cities15000` (≈ 34 000 villes), importées par `pnpm import:geonames` (ou automatiquement par `deploy.sh` au premier déploiement). Chaque ville appartient d'abord à la faction de son pays ; un ré-import ne réinitialise jamais la propriété.
- `GET /api/cities/geojson` géométrie statique (ETag, cache) · `GET /api/world/state` factions + propriétaires · `GET /api/cities?bbox=&country=&q=&limit=&offset=` · `GET /api/cities/:id` · `GET /api/countries`.
- Tests d'intégration : `TEST_DATABASE_URL=postgres://… pnpm test` (la base ciblée est vidée).
- Fond de carte 100 % local (Natural Earth, polices statiques) : aucune dépendance à un service de tuiles.
- Definition of Done et audit du produit : [`docs/DOD.md`](docs/DOD.md).
- Attributions : GeoNames (CC BY 4.0), Natural Earth (domaine public), polices Open Sans (OFL).

## Auth & factions (phase 2)

- **Sessions** serveur (Postgres) : cookie `httpOnly` + `SameSite=Lax`, seul le hash SHA-256 du jeton est stocké, expiration glissante 30 j. Contrôle `Origin` sur les mutations (CSRF), rate limiting par IP.
- **Invité** : `POST /api/auth/guest` (pays + pseudo facultatif) → rattaché d'office à la faction de son pays. Le pays est pré-rempli depuis `Accept-Language` puis confirmé par le joueur.
- **OAuth Google / Discord** (code + PKCE, `state` signé) : un invité qui se connecte conserve son compte et sa progression. Un provider est actif seulement si ses variables `*_CLIENT_ID/SECRET` sont renseignées. URL de callback à déclarer chez le fournisseur : `https://<domaine>/api/auth/oauth/<google|discord>/callback`.
- **Factions** : un joueur appartient à exactement une faction (pays par défaut, ou un clan). Clans ouverts ou sur invitation (code à 8 caractères), chef remplacé automatiquement, dissolution = les villes reviennent à leur pays. Changement de pays : une fois par semaine.
- API : `GET/PATCH /api/me`, `POST /api/auth/logout`, `GET /api/clans`, `GET /api/clans/:id`, `POST /api/clans`, `POST /api/clans/:id/join`, `POST /api/clans/leave`.

## Mini-jeux & attaques (phase 3)

- **Moteur** (`packages/shared/src/minigames`) : interface `MiniGame { generate(seed), parseInput(raw), validate(seed, input) }`, pure et déterministe (PRNG à graine). Le client rend la partie avec `generate`, le serveur la **rejoue** avec `validate`. Le client n'envoie jamais de score, seulement ses actions brutes.
- **Ajouter un jeu** : créer `monjeu.ts` (même interface), ajouter son id dans `MINIGAME_IDS`, l'enregistrer dans `MINIGAMES`, écrire son composant de rendu côté web.
- **Flux** : `POST /api/attacks {cityId}` → graine HMAC liée à la partie + paramètres ; le joueur joue 30 s ; `POST /api/attacks/:id/submit {input}` → score calculé par le serveur. Soumission idempotente (verrou de ligne), forme invalide = 400 sans consommer la partie.
- **Anti-triche (socle)** : graine dérivée par HMAC (non choisissable), contrôle du temps réel mesuré côté serveur (soumission instantanée, tardive, clics « dans le futur »), réactions inhumaines, spam de clics, tir sur cible déjà touchée, plafond de score théorique, cooldown et plafond horaire par joueur. Drapeaux `hard:`/`soft:` conservés en base (jamais renvoyés au client) pour la détection statistique de la phase 5.
- **Réflexes** : cibles à cliquer avant disparition, 20 à 100 points par cible (rapidité + précision), −10 par tir manqué.
- Le score n'est pas encore converti en influence : c'est la phase 4 (capture, état chaud Redis, temps réel).

## Temps réel & capture (phase 4)

- **Choix Socket.IO plutôt que Colyseus** : la synchro d'état par schéma de Colyseus pousse l'état complet d'une room à tous ses clients, à l'opposé de la règle « deltas par viewport » ; Socket.IO offre des rooms natives (une par tuile géographique), la reconnexion automatique avec backoff et un adaptateur Redis pour passer à plusieurs process.
- **État chaud dans Redis** (propriétaire, influence, version par ville). Le client s'abonne aux **tuiles de 22,5°** de sa zone visible (zoom ≥ 5,5, 48 tuiles max, messages limités) : il reçoit un instantané de la tuile, puis uniquement des **deltas** `{id, owner, ver, inf}`. Chaque ville porte un numéro de version : les messages en retard sont ignorés.
- **Capture atomique** : un script Lua (`apps/server/src/world/scripts.ts`) applique l'attaque, sérialise les attaques simultanées et est **idempotent** par identifiant d'attaque. Il est vérifié contre une implémentation de référence en TypeScript (`resolveAttack`, `packages/shared/src/capture.ts`) par un test différentiel aléatoire.
- **Règles** : garnison de 60 à 240 selon la valeur de la ville ; score → 0-100 points d'influence ; attaquer sa propre ville la renforce (plafond 3× la garnison) ; érosion de 10 points/h ; l'attaquant doit **dépasser strictement** l'occupant ; bouclier de 60 s après une capture ; à la capture l'ancien occupant garde la moitié de son influence. Tous ces paramètres sont des constantes de `capture.ts`.
- **Persistance** : write-behind Redis → Postgres toutes les 2 s (villes modifiées uniquement), vidange à l'arrêt, ré-hydratation automatique si Redis est vide (les versions repartent au-dessus du maximum connu).
- **Mode dégradé** : si Redis tombe, l'API reste lisible (copie Postgres), les parties sont scorées et enregistrées, leur effet est mis « en attente » puis rejoué automatiquement au retour de Redis (`/api/health` passe en `degraded`).
- **Flux d'événements** : captures persistées (table `events`, une par attaque) et diffusées à tous, `GET /api/events` pour l'historique.
- **Test de charge** : `pnpm --filter @conquest/server loadtest -- --base http://localhost:3001 --players 1000 --attackers 300 [--timeline]` (comptes, sockets, vraies parties, mesure de la latence de diffusion par un processus sonde séparé). Mesures du 2 décembre 2026, tout sur une machine de 4 cœurs (générateur de charge, Postgres, Redis, site et serveur), base de test de 7 villes (toutes les attaques sur la même zone, suivie par les 1 000 clients — le pire cas) : 0 erreur, 300 parties validées, démarrage p95 11 ms, soumission p95 ≈ 100 ms. Diffusion : ≈ 50 ms en régime normal (lots de 50 ms) ; pendant la rafale (300 parties en 4 s), elle monte jusqu'à ≈ 3,5 s alors que la boucle d'événements du serveur reste sous 10 ms de retard (`conquest_nodejs_eventloop_lag_seconds`) : le goulot est la machine partagée, pas le serveur. À re-mesurer sur le VPS, générateur sur une autre machine. Les mises à jour de villes et le flux sont envoyés par lots (dernier état de chaque ville par tuile ; une écriture par client et par lot).

## Classements, saisons, anti-triche (phase 5)

- **Classements** en sorted sets Redis par saison : joueurs (global et par pays), nations, clans. Points : influence apportée + bonus de capture (`attackPoints`), plus le **revenu des territoires** (valeur cumulée des villes tenues, versée toutes les 5 min, un seul versement par tranche même avec plusieurs processus). Attribution **atomique et idempotente** (script Lua) ; write-behind vers `season_scores`, reconstruction depuis Postgres si Redis est vide, repli sur Postgres si Redis est tombé.
- **Saisons** : durée `SEASON_WEEKS` (4 par défaut). À l'échéance, un verrou inter-processus suspend les nouvelles parties (503), fige le podium, remet chaque ville à la faction de son pays (Postgres et Redis), ouvre la saison suivante et prévient tous les clients par Socket.IO. Comptes, clans et historique des parties survivent.
- **Anti-triche renforcé** (en plus de la validation déterministe) : empreinte de réactions pour détecter le **rejeu d'un enregistrement**, score statistiquement aberrant (z-score en ligne, algorithme de Welford), **fermes de comptes** (IP hachée par HMAC, jamais stockée en clair), limite de débit **par joueur** avec compteurs partagés dans Redis. Les signaux alimentent une suspicion qui décroît de moitié par jour ; au-delà du seuil le joueur est en **shadow ban** (parties jugées normalement, résultat plausible, mais aucun effet sur la carte ni le classement). Chaque attaque n'est analysée qu'une fois, même rejouée.
- **Revue des suspects** : `docker compose exec server node dist/cli/anticheat.js report` · réhabilitation d'un faux positif : `... anticheat.js unban <userId>`.
- API : `GET /api/season`, `GET /api/seasons`, `GET /api/leaderboards/{players,nations,clans}?country=&limit=&offset=`, `GET /api/leaderboards/me`.

## Style

L'interface reprend le design de glsc.fr : fond crème pointillé, contours noirs de 3 px, ombres dures décalées, pastels (banane, menthe, corail, ciel, pêche, lilas), titres en Fredoka et texte en Space Grotesk (auto-hébergées, licence OFL). Les jetons sont dans `apps/web/tailwind.config.ts` et les classes réutilisables (`card`, `btn`, `pill`, `field`) dans `apps/web/src/app/globals.css`. La carte reprend l'habillage : mer bleu ciel, terres crème, contours noirs.

## Finitions, bots, métriques, OAuth (phase 6)

**Effets et alertes**

- **Vagues de capture** : des anneaux concentriques, aux couleurs de la faction conquérante, s'étendent autour de la ville (une source GeoJSON dédiée mise à jour à chaque image, aucun élément DOM). Confettis à l'écran de résultat quand on capture. Désactivés si le système demande moins d'animations.
- **Sons** synthétisés avec Web Audio (aucun fichier à charger) : coups au but (la note monte avec la série), ratés, compte à rebours, fanfare de capture, alerte. Bouton muet mémorisé.
- **Alertes « ta ville est attaquée »** : les membres de la faction attaquée reçoivent une alerte temps réel (toast + son, notification native du navigateur si l'onglet est en arrière-plan et si autorisée). Anti-spam : une alerte de pression par ville et par défenseur toutes les 20 s ; une capture est toujours signalée. L'alerte suit le joueur quand sa faction change.

**Bots d'animation** (`BOTS_ENABLED=true`, activé par défaut en production) : 40 comptes marqués `is_bot` répartis sur les pays les plus riches en villes, qui mènent des « guerres de frontière » et défendent leur territoire. Même chemin que les joueurs (Lua atomique, flux, deltas, alertes) mais pas de mini-jeu, aucun point de classement, aucune analyse anti-triche. Pause automatique au-delà de `BOT_MAX_ONLINE` (20) connectés et pendant un changement de saison.

**Métriques** : `/metrics` au format Prometheus (trafic par route, parties par issue, captures, alertes, drapeaux anti-triche, bots, joueurs connectés, état de Redis, écritures en attente, saison, CPU/mémoire/boucle d'événements). Accessible uniquement depuis le réseau privé (ou avec `METRICS_TOKEN`), jamais exposé par Caddy. Supervision optionnelle : `MONITORING=1` lance Prometheus + Grafana (dashboard fourni dans `infra/monitoring/`), Grafana n'écoute que sur `127.0.0.1:3030` (tunnel SSH). Les journaux sont du JSON structuré (pino), avec masquage des cookies et en-têtes d'autorisation.

**Commandes `deploy.sh`**

```bash
# mise à jour / premier déploiement
curl -fsSL https://raw.githubusercontent.com/gabinlsc/conquest/main/deploy.sh | sudo DOMAIN=conquest.glsc.fr bash
# changer la configuration (redémarre le serveur) : clés OAuth, bots, durée de saison…
curl -fsSL .../deploy.sh | sudo bash -s -- env GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… BOTS_ENABLED=false
# supervision, revue anti-triche, état, journaux
curl -fsSL .../deploy.sh | sudo MONITORING=1 bash
curl -fsSL .../deploy.sh | sudo bash -s -- anticheat report
curl -fsSL .../deploy.sh | sudo bash -s -- status | logs | down
```

**Activer l'OAuth**

1. Google : console Google Cloud → API et services → Identifiants → ID client OAuth (application Web). Discord : portail développeur → Application → OAuth2.
2. URI de redirection à déclarer : `https://conquest.glsc.fr/api/auth/oauth/google/callback` et `https://conquest.glsc.fr/api/auth/oauth/discord/callback`.
3. `deploy.sh env GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… DISCORD_CLIENT_ID=… DISCORD_CLIENT_SECRET=…` : les boutons apparaissent automatiquement pour chaque fournisseur configuré. Les deux flux (Authorization Code + PKCE, `state` signé) sont testés de bout en bout avec un faux fournisseur ; seule la connexion réelle à Google/Discord ne l'a pas été, faute de clés.

## Épreuves (mini-jeux)

Trois épreuves au choix (ou tirage au sort côté serveur), toutes sur la même interface `MiniGame` : le score est normalisé par le plafond théorique de chaque jeu, donc l'influence gagnée est comparable d'une épreuve à l'autre.

| Épreuve     | Principe                                                          | Barème                                             | Où vit la logique      |
| ----------- | ----------------------------------------------------------------- | -------------------------------------------------- | ---------------------- |
| ⚡ Réflexes | cibles à cliquer avant disparition (30 s)                         | 20-100 / cible, −10 par raté                       | `packages/shared`      |
| 🌍 Quiz géo | 10 questions (6 « ville → pays », 4 « pays → capitale »), 4 choix | 100 + jusqu'à 50 de bonus rapidité, −35 par erreur | **serveur uniquement** |
| 🧠 Mémoire  | Simon 3×3, séquence qui s'allonge, une erreur = fin               | 60 + 15/pas + bonus rapidité par manche            | `packages/shared`      |

- **Le quiz garde sa clé de réponses sur le serveur** : le client reçoit les questions et les options, jamais la bonne réponse ; la correction (et la revue des réponses) n'arrive qu'après la partie, à usage unique. Jeu de données : 155 villes et 132 pays (127 avec question « capitale »), uniquement des faits non contestés.
- **Fin anticipée légitime** : répondre aux 10 questions, ou rater à la mémoire, termine la partie avant les 30 s sans être pris pour une triche ; le contrôle de temps réel reste actif (on ne peut pas dater une action dans le futur).
- **Anti-triche propre à chaque jeu** : réponses en moins de 350 ms, appuis à moins de 90 ms, appui pendant l'affichage de la séquence, ordre incohérent (rejets) ; délais métronomiques, 10/10 exceptionnellement rapide, empreinte de temps identique entre deux parties (signaux). Les statistiques de population (score aberrant) sont tenues par épreuve.
- **Ajouter une épreuve** : un fichier qui implémente `MiniGame` (`generate`, `parseInput`, `validate`, `lastInputTime`, éventuellement `endsEarly`), son id dans `MINIGAME_IDS`, son entrée dans `apps/server/src/minigames/registry.ts`, un composant de rendu.
