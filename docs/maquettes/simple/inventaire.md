# Inventaire : chaque fonction de `dev` et sa place dans la maquette

Fait le 2026-12-23 à partir des 24 catalogues de textes français de `apps/web` (`dev` à `a6d4947f`).
La maquette est `index.html`. Une fonction absente de ce tableau est un oubli : la signaler, ne pas la jeter.

| Domaine | Fonctions | Place |
|---|---|---|
| Entrée | Installation, connexion par passkey, mot de passe, code de secours, lien, autoriser un appareil | Écrans « Installation » et « Connexion » |
| App téléphone | Présentation, Felis déjà installé ou non, où trouver le code, scanner, adresse à la main, confirmation, code à comparer, notifications, réglages du téléphone, hors ligne, code expiré, appareil photo refusé | Écran « App téléphone », puis ses moments |
| App Mac | Lancement, choix de l'instance, installation locale, adresse, code à approuver, instances connues, hors ligne, autorisations de macOS, accès à l'écran, bandeau pendant qu'un agent agit | Écran « App Mac », puis ses moments |
| Accueil | Adoption du chat, premier échange, visite guidée, clé d'IA | Accueil, puis conversation d'accueil |
| Colonne | Espaces, recherche globale (pages, réglages, agents, messages, fichiers), catégories, salons, alerte | Colonne ; sur téléphone, barre du bas et Messages |
| Conversation | Commandes `/`, temporaire, plan d'abord, objectif, modèle, citation, écoute, modifier, refaire, repartir d'ici, message en attente, chiffres | Champ de message, « + », toucher un message |
| Conversations | Plusieurs par agent, WhatsApp et Telegram, automatismes, recherche, renommer, copier, résumer, supprimer | Barre sous le nom, « Toutes » |
| Cartes du fil | Question, accord, accord à plusieurs, automatisme, projet, application, relance après inactivité, clé, interface d'agent | Dans le fil : une phrase, deux réponses |
| Agent | Modèle, instructions, versions, page, mémoire (épingler, confiance, durée, origine, place), savoir-faire, outils, à qui il répond, présence, ordinateur, initiative, suppression | Fiche de l'agent |
| Salon | Nom, description, catégorie, accès, écriture, agent ou équipe principale, personnes, silence, archive | Fiche du salon |
| Équipe | Groupes avec chef, ligne directe, propositions, historique, rôles, modèles de rôle, échanges entre agents | Équipe |
| Personnes | Contacts, faits, surnom, fusion, messagerie, messages privés | Contacts, Nouveau message |
| Objectifs | Accord, équipe, discussion, convenu, critères, tours, effort, pause, reprise | Tâches, Objectifs |
| À faire | Plusieurs tableaux, colonnes décrites, étapes, échéance, personnes, commentaires, archives | Tâches, À faire |
| Agenda | Jour, semaine, mois, répétition, participants, agent chargé, rappel, automatismes affichés | Agenda |
| Automatismes | Phrase, essai, toutes les étapes, passages, erreurs, versions, export | Automatismes |
| Fichiers | Question, filtres, classement, lecture, liens et seuil, recalcul, dossiers avec soldes, notes (éditeur, dossiers, carte), corbeille | Fichiers |
| Coffre | Types, génération, qui s'en sert, garde, coffre partagé, import | Mots de passe |
| Créations | Filtres, modèles, versions, partage, mini-app (code, données, accès), design complet | Créations |
| Code | Conversations par branche, Claude Code, Codex, OpenCode, diff, terminal, aperçu, Git, course ; projets (source, taille, machine, variables, accès, copies) | Code |
| Ordinateurs | Écran en direct, prise de main, réveil, temps par agent | Ordinateurs |
| Réglages | Fournisseurs, modèles, recherche web, machines louées, consommation et heures d'activité, limites, messageries, e-mails, agendas, webhooks, SMTP, MCP, machines, macOS, code, interfaces, profil, sécurité, voix, notifications, apparence, espace, membres, rôles, entrées, ressources, journal, état, mises à jour, réinitialisation | Réglages |
| Devtools | Étapes, contexte, cache, rejouer | Réglages, Devtools |
| Mac | Panneau de la barre des menus, dictée partout, téléchargement | Réglages, Machines |

Vérification : chaque page, fiche et écran est ouvert par un script sur téléphone et ordinateur, sans
erreur ni débordement non voulu ; deux passages aléatoires de plus de 150 clics sans écran vide.
