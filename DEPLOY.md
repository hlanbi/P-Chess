# Guide de Mise en Production — P-Chess

Ce guide détaille les étapes pour déployer **P-Chess** en ligne afin de partager les liens publics `/bot/[slug]` avec tes amis.

---

## 1. Créer la base PostgreSQL gratuite (Neon ou Supabase)

1. Crée un projet gratuit sur [Neon.tech](https://neon.tech) ou [Supabase](https://supabase.com).
2. Récupère les deux URLs de connexion PostgreSQL :
   - `DATABASE_URL` : URL de connexion (pooled).
   - `DIRECT_URL` : URL de connexion directe (sans pooler, utilisée par Prisma lors du `db push`).

---

## 2. Configurer le projet sur Vercel

1. Pousse ce dépôt sur GitHub / GitLab.
2. Importe le dépôt dans [Vercel](https://vercel.com/new).
3. Dans **Build & Development Settings**, remplace la commande de build par :
   ```bash
   npm run build:postgres
   ```
4. Dans **Environment Variables**, ajoute les 4 variables suivantes :
   - `DATABASE_URL` : ton URL PostgreSQL pooled
   - `DIRECT_URL` : ton URL PostgreSQL directe
   - `SESSION_SECRET` : génère une clé aléatoire robuste (`openssl rand -hex 32`)
   - `NEXT_PUBLIC_APP_URL` : l'URL publique de ton domaine Vercel (ex: `https://p-chess.vercel.app`)

---

## 3. Vérifications avant ouverture publique

- *(Optionnel)* Personnalise les informations légales via les variables `NEXT_PUBLIC_LEGAL_*` (voir `.env.example` et `src/lib/legal-config.ts`).
- Vérifie localement les schémas Prisma, les tests unitaires, le build de production et les tests d'intégration API :
  ```bash
  npm run prisma:validate
  npm test
  npm run typecheck
  npm run lint
  npm run build
  npm run test:integration
  ```
- Après déploiement, vérifie la santé de l'application et de la base PostgreSQL sur :
  ```text
  GET https://<ton-domaine>/api/health
  ```
  *(Réponse attendue : `200 OK` avec `{"status":"ok","database":"up"}`)*
