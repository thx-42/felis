# Seconde passe sur le cœur de Felis

Même révision de dev, `473203d1`. Les chemins S et W désignent respectivement `apps/server/src/` et `apps/web/src/`. Cette passe suit les transitions entre modules. Un scénario annoncé comme « lecture » est un test proposé, sans preuve expérimentale.

## C1 · Relecture des événements filtrés à chaque reconnexion

**Lecture, performance** — W/chat/use-thread.ts:35-68 ouvre EventSource avec le curseur initial. S/api/runs.ts:25-68 privilégie ensuite Last-Event-ID. Le serveur avance son curseur local avant le contrôle de lecture mais ne transmet un identifiant que pour les événements visibles. Il coupe le flux au bout de cinq minutes. S/runs/journal.ts:27-38 recharge les événements par lots de 500.

Si le dernier événement visible porte le numéro 100 et que 5 000 événements de fils privés suivent, le navigateur reste à 100. Tant qu’aucun événement visible ne suit, chaque reconnexion relit ces dix lots et réévalue les droits. Le contenu filtré reste privé. Le coût augmente avec le nombre d’onglets ouverts.

Envoyer en fin de lot filtré une mise à jour du seul champ SSE id, sans données, en conservant les contrôles de lecture. Dans Chromium, fermer le flux après un lot privé et vérifier le curseur de reconnexion, l’absence de message privé et la réception du prochain message visible une seule fois.

## C2 · Suppression d’un fil temporaire redevenu actif

**Reproduit, priorité haute** — S/chat/temporary.ts:30-52,60-90 sélectionne les fils inactifs depuis cinq minutes. Le traitement attend l’arrêt des exécutions et la suppression du fil précédent. Pendant cette attente, S/api/branches.ts:38-40 et S/chat/branch.ts:186-195 peuvent renouveler seenAt. La transaction de suppression ne vérifie plus cette valeur.

Essai temporaire dérivé de S/api/access.test.ts:130. Création de deux fils temporaires via Hono, dates ramenées à zéro en SQLite, démarrage du balayage avec un seuil à une seconde, puis mise à jour des deux dates comme le fait keepAlive avant la reprise du balayage. **Zéro fil conservé sur deux**. L’essai impose l’ordre des opérations en base. Il ne mesure pas la fréquence de la course en production. La suppression des pièces jointes privées est déduite du code.

Revérifier l’expiration avant l’arrêt, puis dans la transaction avant tout effacement. Supprimer les fichiers seulement si le fil a effectivement été retiré. Garder la purge explicite au démarrage distincte du balayage périodique.

## C3 · Règles de rappel différentes selon le chemin de lecture

**Lecture, priorité haute** — S/memory/memory-note.ts:28-60 exclut les souvenirs itinérants quand un agent personnel intervient pour un tiers. S/memory/memory-tools.ts:105-110,228-240,259-266 vérifie le droit de lecture de l’agent mais ajoute les souvenirs itinérants de son espace d’origine sur correspondance textuelle. S/memory/memory-store.ts:120-132 ne reçoit pas l’identité du demandeur. S/runs/lookups.ts:121-128,171-172 limite le contrôle du propriétaire à d’autres outils.

Appliquer le même filtre de visibilité au contexte initial et à la recherche, avant classement et limitation du nombre de résultats. Étendre S/agents/personal-access.test.ts avec un souvenir fictif autorisé pour le propriétaire et absent des deux chemins pour un tiers. Aucun accès à des données réelles ni divulgation en production constatée.

## C4 · Acceptations concurrentes d’un profil

**Reproduit, fiabilité** — S/api/identity.ts:43-56 et S/agents/apply-profile.ts:51-70,143-207. Deux requêtes sur la même proposition peuvent toutes deux lire applied à faux avant la première attente de lecture du fichier. Si le pseudo reste identique, la réservation du pseudo n’intervient pas. La mise à jour de la carte se fait par identifiant seul. Deux validations divergentes peuvent donc être acceptées. Deux modifications successives de cartes distinctes ne suffiraient pas à démontrer ce défaut.

Essai temporaire dérivé de S/api/identity.test.ts avec le pseudo initial nouveau1 et deux noms différents. Les deux requêtes Hono ont reçu 200, contre 200 puis 404 attendus. Sérialiser par agent dès le chargement, puis relire la proposition. Envoyer simultanément deux choix différents pour la même carte, sans changer le pseudo. Exiger une seule acceptation et la concordance entre fichier, carte et profil en base.

## C5 · Une reprise peut en remplacer une autre

**Lecture, priorité haute** — S/runs/queue.ts:56-61,220-255 libère la place quand une exécution ordinaire se met en attente. Les agents suivants peuvent continuer. S/runs/decisions.ts:145-185 reprend chaque exécution par identifiant à la dernière décision. Si A et B attendent chacun une décision et que C travaille dans le même fil, les deux reprises différées utilisent la même clé dans S/runs/held-answers.ts:5-20. La seconde remplace la première. La décision reste enregistrée, mais la première exécution peut rester en attente. Les tours CLI encore ouverts empruntent un autre chemin.

Conserver les reprises dans l’ordre par fil, dédupliquer par exécution et ignorer celles déjà annulées sans bloquer la suivante. Tester deux décisions pendant le troisième tour, puis l’annulation de la première avant libération du fil.

## C6 · Proposition invalide sans possibilité de correction

**Reproduit, fiabilité** — S/mcp/proposal.ts:139-164 refuse une proposition sans source. S/runs/step-results.ts:57-81 sait expliquer le refus. Pourtant S/runs/execute.ts:226-245 ne garde ouvert que show_ui parmi les cartes rejetées. Si le modèle émet uniquement cette proposition sans texte, la collecte lève MODEL_BAD_TOOL_CALL avant le retour du motif au modèle.

Dans une copie temporaire de S/api/mcp-card.test.ts, le modèle simulé propose « Carnet » sans source puis prévoit une réponse corrigée. Le dernier message reste celui de l’humain et l’exécution indique « Le modèle a mal formé sa proposition. Relance un tour ou change de modèle. » Le même embranchement existe pour propose_project, vérifié par lecture seulement.

Conserver les propositions corrigeables pour le traitement de S/runs/loop.ts:240-250 comme pour show_ui. Tester la correction au tour suivant, l’absence de création avant validation et le maintien de la limite de tours.

## C7 · Reprise avant la fin des outils

**Lecture, fiabilité** — S/api/chat.ts:169 et S/runs/decisions.ts:45-46,145-185. Deux approbations simultanées d’appels du même tour peuvent passer les deux lignes de pending à running avant que le premier outil finisse (S/runs/tool-calls.ts:132-155). Dès le premier résultat, pendingOf est vide. La reprise est demandée alors que le second outil travaille encore.

S/runs/loop.ts:97-104,208-217 vérifie les résultats et peut remettre le tour en attente. Le défaut démontrable est une transition prématurée. Une double exécution du modèle ou de l’outil n’est pas établie. Vérifier la fin de tous les appels concernés avant reprise. Tester deux approbations avec un résultat retardé et exiger une seule transition de reprise après ce résultat.

## Vérifications qui changent le diagnostic

- **Connexions MCP** — S/mcp/pool.ts:145-158,218-241. L’hypothèse d’une connexion fermée remise durablement en cache par un second appel est écartée. Celui-ci retourne directement la promesse en cours. Seul le créateur remplit le cache et la fermeture en retire la même instance. Une interruption ponctuelle pendant une reconfiguration reste possible.
- **Débit du flux** — Le coût par abonné est réel pour les lots de C1. S/chat/access.ts:151-169 relit le fil et son canal, puis contrôle l’accès. L’estimation de 2 000 requêtes par seconde proposée en revue est écartée. S/runs/execute.ts:69,139-160 regroupe les fragments sur 80 ms, avec des vidages ponctuels. Le nombre de lectures dépend également du canal. Mesurer les requêtes en rattrapage avant toute optimisation. Un cache de droits qui survit à une modification des accès serait incorrect.
- **Portée du diagnostic** — C4 concerne la même proposition consommée deux fois. C5 concerne les reprises différées de deux exécutions. C7 concerne deux appels d’une seule exécution. Ces scénarios réclament trois tests distincts.
