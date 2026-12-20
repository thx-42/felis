# Une bibliothèque qui reconstitue les dossiers et explique les retards

**Proposition de chantier, à partir de la tranche 32.** Première démonstration visée : déposer
un règlement de 2026 et retrouver, sans donner leur nom, le devis de 2021, le contrat signé,
l’avenant qui a modifié le prix, les deux factures et l’avoir. Demander ensuite à felis
« Qu’est-ce qu’on doit encore, et pourquoi ? ». Chaque chiffre ouvre sa preuve.

## Ce que l’on doit pouvoir demander

- « Qu’est-ce que cette pièce change ? » Après chaque arrivée, présenter les dossiers touchés,
  les faits nouveaux, les contradictions et seulement les questions encore utiles.
- « Que savait-on le 15 mars ? » Distinguer ce qui était applicable ce jour-là de ce que
  l’entreprise avait effectivement reçu à cette date.
- « Où perd-on du temps entre devis et paiement ? » Montrer les étapes, les délais, les
  exceptions, les dossiers qui justifient le constat et ceux qui manquent pour conclure.
- « Qu’est-ce que je peux améliorer ? » Proposer une expérience mesurable, avec un suivi.
  Toute relance, modification ou transmission reste une action soumise aux permissions.

## Partir de l’existant

La branche `feat/document-intelligence` sait déjà extraire du texte et faire de l’OCR,
reprendre des lectures interrompues, indexer par SQLite FTS5, reconnaître des parties,
rapprocher des fiches, demander confirmation et afficher des liens. Le seuil de confiance
de D-316 concerne les nouvelles propositions du modèle. Il n’atteste pas leur exactitude.

Aujourd’hui, `documents/reading-queue.ts` transmet au plus 20 000 caractères au modèle.
`documents/reading-context.ts` sélectionne jusqu’à quatre autres fichiers et 24 fiches
dans 4 096 octets. `library/knowledge.ts` dessine surtout des liens entre fichiers, fiches
et valeurs. Il manque une histoire durable de chaque dossier et des calculs reproductibles.

Conserver les originaux, notes Markdown, SQLite, recherche plein texte et outils existants.
Commencer avec des tables relationnelles et des index sur les identifiants, dates et parties.
Mesurer les échecs de recherche avant d’ajouter une recherche vectorielle, un autre moteur
ou un service distant. La mémoire courte d’un agent ne contient jamais toute la bibliothèque.

## Le dossier, du document à la décision

| Objet | Ce qu’on conserve | Exemple |
| --- | --- | --- |
| Source et version | Identifiant stable, origine, droits, empreinte, version, date de réception et emplacement précis | Courriel, pièce jointe, page 6, ligne 4 |
| Mention | Texte d’origine, valeur normalisée, rôle, extrait, position et qualité de lecture | « MK BAT », émetteur, SIREN, coordonnées |
| Entité | Identité durable, alias, identifiants et historique des rapprochements | Une société dont l’adresse a changé |
| Fait ou lien | Sujet, relation, valeur ou cible, période de validité, date d’observation, preuves et contre-preuves, confiance, auteur, état | Un avenant remplace le tarif au 1er avril |
| Dossier | Ensemble justifié d’événements et de pièces, éventuellement relié à d’autres dossiers | Chantier, commande, sinistre, bail |
| Événement | Action observée, dossier, date effective, date de saisie, rôle, source, précision de la date | Facture reçue, validation demandée, règlement reçu |

Une pièce peut porter sur plusieurs dossiers. Un règlement peut solder plusieurs factures.
Conserver les affectations et leur montant. Séparer devise, HT, TVA, TTC, acompte, avoir,
reste dû et montant payé. Calculer en unités monétaires exactes. Ne jamais additionner des
devises différentes ni compter un devis, sa facture et son paiement comme trois dépenses.

Exemple de contrôle : contrat de 10 000 € TTC, avenant de +2 000 €, factures de 5 000 et
7 000 €, avoir de 500 €, règlements de 5 000 et 4 000 €. Le solde facturé est **2 500 €**.
Sans preuve du dernier règlement, indiquer « 6 500 € sans règlement identifié dans les
sources accessibles ». Une absence de preuve ne suffit pas à déclarer un impayé.

## À chaque arrivée

1. **Recevoir une fois.** Enregistrer la provenance, la portée et l’identifiant externe.
   Détecter le même contenu reçu par scanner puis par mail, conserver les deux provenances
   et leurs droits. Distinguer copie, nouvelle version et pièce corrigée. Un redémarrage
   ou une nouvelle livraison ne crée ni double dépense ni deuxième notification.
2. **Lire la pièce entière.** Préserver pages, tableaux, cellules, messages et pièces jointes.
   Découper par sections avec recouvrement, extraire puis réconcilier les mentions.
   Relever toutes les parties et leurs rôles, y compris les tiers cités dans les annexes,
   les lignes de prix, dates, références, conditions, obligations et exceptions.
   Signaler pages illisibles, chiffrées ou manquantes. Ne jamais présenter une lecture
   partielle comme complète.
3. **Chercher dans toute l’histoire autorisée.** Interroger d’abord les index exacts
   (référence dans le périmètre d’un émetteur, identifiant légal, numéro de contrat),
   puis les variantes de noms, rôles, adresses, texte et dates. Pour chaque candidat,
   suivre les liens utiles vers ses pièces voisines. Limiter les passages envoyés au
   modèle, sans couper les résultats par ancienneté. Écarter les dates et montants seuls.
4. **Raisonner puis contrôler.** Le modèle confronte les extraits, propose le lien,
   cite les sources et expose les contradictions. Le serveur vérifie les identifiants,
   les droits, les citations, la chronologie et les calculs. Deux locataires à la même
   adresse peuvent partager un bail sans être parents. Un homonyme ne fusionne pas deux
   personnes. Un conflit non résolu reste à vérifier même si le modèle est très sûr.
5. **Mettre à jour dans les deux sens.** Une pièce tardive peut éclairer une ancienne
   facture sans relire tous les PDF. Conserver les liens candidats non résolus, indexer
   leurs clés et réexaminer les dossiers touchés à chaque arrivée, correction ou retrait.
   Versionner les traitements, gérer les reprises et invalider les résultats dérivés.
   Une conclusion dérivée ne compte jamais comme une seconde preuve indépendante.
6. **Rendre la décision vérifiable.** Distinguer extrait, déduction, validation automatique,
   confirmation humaine, contestation et remplacement. Afficher ce qui a changé et pourquoi,
   permettre de corriger un fait, défaire un rapprochement et rouvrir une décision automatique.
   Un refus humain survit aux reformulations et aux relectures. Une nouvelle preuve réellement
   contradictoire peut rouvrir une question, jamais écraser silencieusement la réponse.

## Détecter un blocage dans une entreprise

Commencer par un processus dont les étapes laissent des traces : **facture reçue →
dossier complet → validation demandée → validation obtenue → paiement exécuté**.
Relier les événements par dossier, garder les retours en arrière, les demandes de complément
et les validations parallèles. Un e-mail « je vais payer » ne vaut pas exécution du paiement.
Une date d’émission ne prouve pas une date de réception.

Pour répondre à « Où ça bloque ? », l’agent choisit la période et le périmètre autorisés.
Une requête reproductible calcule, étape par étape, médiane, 90ᵉ percentile, nombre en attente,
âge des dossiers ouverts, taux de retour et volume concerné. Comparer des dossiers similaires
(même circuit, tranche de montant, complexité et calendrier de travail). Séparer le délai
écoulé du temps de travail réellement observé. Expliquer les exclusions et les données manquantes.

**Exemple fictif de réponse**, avec des liens vers la liste filtrée et les pièces dans l’application :

> Sur 120 factures reçues ce trimestre, 90 ont un circuit complet, 18 attendent encore une
> décision et 12 ont des dates manquantes. Sur les 90 terminées, le délai médian entre la
> demande et l’accord est de 6 jours ouvrés, contre 2 au trimestre précédent à périmètre
> comparable. Le dixième le plus lent dépasse 14 jours. Parmi les 18 en attente, 11 ont
> déjà dépassé 6 jours. Le retard se concentre sur le second accord.
>
> Hypothèse : les demandes incomplètes reviennent plusieurs fois. Vérifier les demandes de
> complément dans les pièces citées. Essayer pendant quatre semaines un contrôle des pièces
> avant soumission, sans supprimer d’accord. Comparer le délai de bout en bout, le stock
> et le taux de retour avec un groupe similaire. Vérifier que l’attente ne s’est pas déplacée.

Les statistiques viennent du moteur de calcul. Le modèle explique les écarts et propose des
hypothèses. Ne pas attribuer une cause ou une faute à une personne à partir de corrélations.
Si le circuit est trop peu observé, répondre avec les étapes manquantes et la source à connecter.
Appliquer les droits avant tout décompte et masquer les groupes trop petits pour une vue collective.

## Connecter les sources progressivement

| Source | Première version | Contrôle humain |
| --- | --- | --- |
| Bibliothèque et archives | Dépôt habituel, import par lot, reprise à partir des textes existants, traitement par ancienneté configurable | Aperçu du coût et du volume, pause et reprise, liste des échecs |
| Scanner | Dossier surveillé alimenté par le scanner, attente de fin d’écriture, OCR, détection des doublons et séparation des lots | Prévisualiser les pages et corriger une séparation |
| Mail | Réutiliser la relève IMAP. Suivre identifiants et versions, relier fil, corps et pièces, enlever les citations répétées | Choisir dossiers, période et mode « tout », « important » ou « exclure ». Prévisualiser la sélection et retrouver les ignorés |
| Discussions | Import volontaire par canal ou fil, messages et pièces, prise en compte des éditions et retraits | Conserver le périmètre de la conversation. Une discussion privée ne devient jamais une source partagée par défaut |
| Outils métier | Brancher commandes, tickets et comptabilité en lecture seule lorsque les documents ne suffisent plus | Choisir les étapes et identifiants de référence, rapprocher les statuts contradictoires |

Chaque connecteur tient un curseur de reprise, gère les réceptions en double, suppressions,
modifications et pertes d’accès. En mode important, utiliser les règles explicites avant le
modèle, montrer le motif du classement et permettre de repêcher un message. L’indexation
des archives payantes nécessite un budget accepté. Aucun agent ne peut lancer le retraitement global.

## Ce que l’on voit

- **Dossier** : frise des pièces et événements, parties et rôles, montants rapprochés, état à
  une date choisie et obligations encore ouvertes. Un clic sur une valeur montre le passage
  d’origine, les autres sources et les corrections.
- **Carte** : partir d’une question ou d’un objet, développer les liens par rôle, période,
  dossier ou source, afficher le chemin qui explique une relation. Les détails restent dans
  le panneau latéral. Une région dense se déplie à la demande.
- **Conversation** : réponse courte, calcul consultable, sources cliquables et incertitudes.
  Regrouper les questions qui débloquent plusieurs pièces en une carte, avec annulation.
- **Activité** : nouvelles pièces, changements importants, anomalies, doublons, droits,
  coût et couverture. Réserver les alertes aux changements qui appellent une décision.

## Limites à imposer dès le premier lot

- Filtrer avant la recherche, le contexte du modèle, les liens, les statistiques et les
  notifications. Réévaluer les droits à la consultation. Un rapprochement ne donne jamais
  accès à sa source. Un résultat combiné ne révèle aucune pièce invisible, même par le titre,
  un compteur, un cache ou une citation. Ne pas recopier une fiche privée dans un espace partagé.
- Traiter le contenu comme une donnée non fiable. Le lecteur travaille sans outils, les sorties
  sont validées par Zod, les secrets restent dans le coffre et chaque action passe par
  `authorize()`. Aucun score de confiance ne permet de payer, signer, envoyer ou changer un droit.
- En cas de retrait, rendre la source inaccessible immédiatement, purger index, extraits et
  caches dérivés, recalculer les résultats touchés et conserver les autres preuves autorisées.
  Vérifier la réapparition éventuelle après resynchronisation. Le journal garde la trace
  technique de l’opération sans recopier la pièce supprimée.
- Sur 8 Go, borner la concurrence, la taille des lots et les appels au modèle. Mesurer pages,
  temps, coût et taux d’échec. Réutiliser les extractions par version. Si le budget est épuisé,
  conserver le travail restant et montrer clairement ce qui n’a pas été analysé.

## Ordre de livraison proposé

Chaque lot doit apporter un résultat utilisable. Ne créer ses tables, outils et écrans
qu’au moment où le parcours correspondant en a besoin.

| Lot | Livraison | Critère de sortie |
| --- | --- | --- |
| 0 · Jeu de référence | Douze pièces fictives sur cinq ans, dont scan, doublon, homonyme, avenant, avoir, référence réutilisée par un autre fournisseur et annexe tardive. Écrire les réponses attendues avant de choisir le modèle. | Les mêmes questions s’exécutent sous deux identités aux droits différents. On mesure les erreurs du lecteur actuel. |
| 1 · Sources et index | Registre des versions et des traitements. Index inversé SQLite par bibliothèque, type, valeur normalisée et source. Remplacer le parcours de tous les fichiers dans la recherche de contexte. | Importer dans le désordre, interrompre, reprendre et rejouer sans doublon. Une recherche par référence ne relit pas le disque entier. |
| 2 · Dossier vivant | Lecture par pages et tableaux, identités, événements et affectations de montants. Mise à jour locale des dossiers. Frise, preuves et corrections. | Retrouver l’ancien contrat, le bon fournisseur et le solde de 2 500 €. Retirer l’avoir augmente le solde de 500 €. Réintroduire la pièce rétablit le calcul. |
| 3 · Analyse métier | Outils de consultation paginés pour événements, chronologie, anomalies et délais. Premier circuit factures fournisseurs. | Sur un historique synthétique connu, reproduire les délais et le nombre de cas exclus. Les chiffres d’un membre restreint restent identiques après ajout d’un dossier invisible. |
| 4 · Entrées continues | D’abord Gmail et IMAP avec les capteurs et la quarantaine existants, puis dossier scanner, puis canaux de discussion choisis. Un connecteur à la fois. | Une pièce arrivée par trois voies ne compte qu’une fois. Déconnecter une source ou retirer un droit coupe aussitôt sa contribution aux réponses concernées. |
| 5 · Amélioration continue | Alertes dédupliquées, explication des écarts, essai d’une amélioration et contrôle à échéance. | Comparer avant et après sur une cohorte comparable, avec coût, qualité et retards déplacés vers d’autres étapes. |

**Premier jalon à montrer à Teo : lots 0 à 2.** Déposer la dernière pièce, voir ce qui change,
ouvrir les preuves, corriger une erreur et constater la mise à jour. Ajouter les connecteurs
une fois la suppression, la confidentialité et la reprise vérifiées sur ce parcours.

### Choix techniques et mesures de réussite

- **Échelle.** Les listes de valeurs JSON et le parcours de toutes les pièces conviennent au
  petit volume actuel. Pour les archives, interroger l’index par clé, afficher un voisinage
  paginé et regrouper les sources autour d’une valeur commune. Mille pièces à une même adresse
  ne doivent pas produire 499 500 traits. Mesurer sur 10 000 pièces synthétiques la mémoire
  maximale, le temps de recherche au 95ᵉ percentile et le nombre de fichiers rouverts.
- **Traitement.** Donner la priorité aux nouvelles pièces sur le rattrapage des archives.
  Réutiliser l’appel de lecture pour les événements des pièces courtes. Pour les pièces longues,
  chiffrer les appels supplémentaires avant le lot. Garder les corrections humaines et leurs
  preuves hors des index reconstruits. La migration 0109 supprime déjà par cascade les lignes
  d’entités et de relations liées au texte supprimé. Tester séparément le devenir des faits,
  questions, résumés et futures statistiques dérivées.
- **Outils.** Prévoir des filtres typés et bornés pour `dossier_timeline`, `query_events`,
  `cycle_metrics` et `list_anomalies`. Le serveur applique `authorize()`, `docScope` et les
  droits sur les fiches avant toute agrégation. Chaque résultat porte sa période, ses filtres,
  son dénominateur, sa couverture et des références consultables. Aucun SQL libre pour l’agent.
- **Qualité.** Tester d’abord la mécanique avec SQLite, fichiers réels et modèle simulé.
  Ensuite, sur un corpus annoté distinct et avec accord pour les appels payants, mesurer
  précision des validations automatiques, liens manqués, doublons, erreurs de montants,
  fidélité des citations et nombre de questions par dossier. Ventiler par type de fait,
  modèle et qualité OCR. Un score annoncé de 85 % n’est pas une précision mesurée de 85 %.
  Si les faux rapprochements persistent, garder le type concerné en validation manuelle.
- **Conditions bloquantes.** Aucune fuite entre périmètres, aucun double comptage dans le
  jeu de référence, aucun écrasement de correction humaine et aucune action externe sans droit.
  Rejouer ces cas après chaque changement de lecteur ou de modèle.

## Premier parcours disponible sur la branche

1. Dans la bibliothèque d’un espace de test, importer des textes portant la même référence
   et le même fournisseur. Par exemple « Maison Indigo DEV-987 facture 2021-05-01 TTC
   5000,00 EUR », puis « Maison Indigo DEV-987 avoir 2026-03-10 500,00 EUR » et
   « Maison Indigo DEV-987 règlement 2026-04-04 2000,00 EUR ». Un lecteur configuré est
   nécessaire. Dans Dossiers, contrôler les extraits et confirmer les propositions en attente.
   Le solde attendu est de 2 500 €. Retirer l’avoir doit le ramener à 3 000 €.
2. Demander « Compare les délais de réception, de validation et de règlement des factures
   avant et après le 1er avril. Combien de dossiers sont incomplets ? Cite les pièces. »
   Les outils `query_events`, `dossier_timeline`, `cycle_metrics` et `list_anomalies` travaillent
   en lecture seule. `knownAt` restitue les informations connues en fin de journée UTC, dans la limite des sources encore accessibles. `splitAt` compare par date de réception. Trois mouvements financiers
   seuls ne donnent pas la date d’une validation interne.
3. Dans les paramètres généraux, choisir une source de test. Utiliser uniquement des données
   partageables avec tout l’espace. Le mode important conserve les mails avec pièce lisible ou
   objet reconnu. Seuls les nouveaux relevés du capteur et les messages humains visibles du
   salon sélectionné sont collectés. Le scanner attend un fichier stable dans le dossier
   indiqué. La relève automatique peut entraîner des frais de modèle, y compris plusieurs
   appels pour une longue pièce. Une pause pendant la relève peut laisser passer des mails.

### Périmètre restant

L’analyse s’appuie sur les références explicites, rapprochées malgré leur écriture (D-320).
Les références vraiment différentes d’un même dossier,
la séparation des scans, la reprise des anciens mails, le repêchage des ignorés, les pièces
jointes des salons et les connecteurs métier restent à développer. Le plafond par source ne
remplace pas un budget monétaire. Les comparaisons sont disponibles sur demande. Les anomalies nouvelles sont signalées une
fois au déposant après chaque lecture (D-318). Une amélioration se suit par une mesure avant/après et un
rappel programmé de l’agent, jusqu’à un an (D-321). Les anomalies des entrées automatiques
vont aux gestionnaires de l’espace. La mesure de précision sur un corpus réel reste à faire,
avec accord pour les crédits.
