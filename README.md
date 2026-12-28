# Somnolence Detection

Application web de détection de somnolence au volant. La caméra analyse le visage
(MediaPipe), calcule le niveau de somnolence et envoie une alerte ntfy à un proche
si le conducteur ne réagit pas.

**Site en ligne :** https://somnolence-detection.vercel.app

## Architecture

- **Frontend + API** : Next.js, déployé sur Vercel
- **Base de données** : PostgreSQL sur Neon
- **Code source** : GitHub
- **Alertes** : ntfy

## Fonctionnalités

- Inscription et connexion (session sécurisée)
- Calibration des seuils de détection
- Moniteur en temps réel avec alertes
- Historique des épisodes de somnolence
- Page d'analyse des modèles de détection

## Lancer en local

1. Installer les dépendances :

   ```bash
   npm install
   ```

2. Créer un fichier `.env.local` à la racine :

   ```
   DATABASE_URL=votre_chaine_de_connexion_neon
   SESSION_SECRET=une_longue_valeur_aleatoire
   ```

3. Créer les tables `users`, `settings` et `episodes` dans la base Neon.

4. Démarrer le serveur :

   ```bash
   npm run dev
   ```

L'application est disponible sur http://localhost:3000.

## Déploiement

1. Pousser le code sur GitHub.
2. Importer le dépôt dans Vercel (preset Next.js).
3. Ajouter `DATABASE_URL` et `SESSION_SECRET` dans les variables d'environnement.
4. Déployer. Chaque `git push` déclenche un nouveau déploiement.

## Sécurité

Les secrets ne sont jamais dans le code : ils sont dans `.env.local` (ignoré par Git)
et dans les variables d'environnement de Vercel.

## Auteurs

- Yosra Ben Hmida
- Wafa Ennour