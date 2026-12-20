# PR 7 : qui est qui (rapprochement des noms)

Branche `feat/people-name-matching` depuis `dev` après les PR 5 et 6. La logique de score est un
bon candidat à déléguer (fonction pure, tests en tableau).

## But (ce que Teo voit)

Carte « …, c’est toi ? » dans Aujourd’hui (pas d’écran à part, les seuils ne s’affichent pas). « BABOU Teo », « Teo B. », « teo babou », « Theo BABOU »
sont reconnus comme Teo Babou. Chaque rapprochement a une confiance :
- **90 % et plus** : relié seul, le nom s’ajoute à « Aussi appelé » sur la fiche.
- **De 50 à 90 %** : question dans Aujourd’hui (« « Theo BADOU », c’est toi ? ») avec la raison
  (« même prénom, adresse identique, une lettre de différence ») ; **aussi par message** si le
  document est important (identité, impôts, banque, santé, juridique).
- **Moins de 50 %** : nouvelle fiche proposée.
- Les **entités** (personnes et entreprises sans compte, PR 5 et 6) passent par le même
  rapprochement : « DUPONT CHAUFFAGE SARL » et « Dupont Chauffage » sont la même fiche. Pour une
  entité sous 90 %, pas de question : fiche « À vérifier » (fusion possible depuis la fiche).
- Seuils fixes (validés par Teo). Doute sur quelqu’un : question à la personne et aux admins, la
  première réponse tranche, l’autre voit qui a répondu (infrastructure de la PR 5).

## Conception (tranchée)

- **D’abord sans modèle** : normalisation (minuscules, accents retirés par `normalize("NFD")`,
  ponctuation, ordre des mots ignoré), initiales (« Teo B. »), distance d’édition par mot (une
  lettre près), plus des indices forts : adresse, e-mail, téléphone, SIREN. Score de 0 à 100.
  Bibliothèque : `fastest-levenshtein` (MIT, très utilisée, typée) ; à noter dans
  `docs/decisions.md`. Rien d’autre.
- **Modèle seulement entre 50 et 90** : un appel court en sortie structurée (zod) avec les
  candidats et les indices, qui renvoie un score et une raison. Jamais pour les cas évidents.
- **Alias** : table `card_alias` (`memberId`, `value`, `confidence`, `confirmedBy?`), affichée sur
  la fiche.
- Chaque rapprochement → journal (PR 2).

## Tests

Tableau nom → décision attendue, sans modèle : « BABOU Teo » 99, « Theo BABOU » ≥ 90,
« Theo BADOU » entre 50 et 90, « T. Babou-Lemaire » < 50 ; « DUPONT SARL » avec SIREN identique
≥ 90. Question créée pour la zone grise, envoyée par message seulement pour un type important.
