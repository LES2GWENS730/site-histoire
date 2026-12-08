# Quiz d’histoire en ligne

Le site fonctionne avec un petit serveur Node.js. Les résultats sont enregistrés sur le serveur et visibles par toute personne ayant accès à l’adresse du site. Ne saisissez aucune information personnelle : aucun nom d’élève n’est demandé.

## Essai sur l’ordinateur

Installe Node.js 20 ou plus récent, puis lance `npm start` dans ce dossier. Ouvre ensuite `http://localhost:3000`. Les résultats sont conservés dans `data/submissions.json`.

## Mise en ligne sur Render

1. Place ces fichiers dans un dépôt GitHub privé ou public et pousse-les sur GitHub.
2. Dans Render, crée un **Blueprint** à partir de ce dépôt; Render détectera `render.yaml`.
3. Le service utilise un disque persistant pour garder les résultats entre les redémarrages. L’ajout et l’usage du disque Render peuvent être payants selon le forfait.
4. Ouvre l’adresse HTTPS du service, puis ajoute `/reponses.html` pour consulter les réponses.

La consultation et l’envoi sont publics, sans connexion ni mot de passe, conformément au choix de ne pas traiter ces résultats comme confidentiels. Toute personne connaissant l’adresse peut consulter les réponses envoyées. Le stockage du quiz est limité à 10 000 résultats.
