# PR 4 : accords envoyés à ceux qui tranchent

Branche `feat/people-approvals` depuis `dev` après la PR 3. Tâche critique (permissions) :
l’orchestrateur la fait lui-même.

## But (ce que Teo voit)

Carte dans Aujourd’hui et écran « Messageries » de la maquette (pas d’écran à part). Une personne demande une action « Avec accord » depuis sa
messagerie ; l’agent lui dit qu’il demande l’accord. Ceux qui peuvent trancher reçoivent la
demande **dans leur messagerie** (boutons Autoriser / Refuser) **et dans felis** (Aujourd’hui). Le
rôle choisit le mode : **le premier qui répond décide**, ou **d’un commun accord** (tous
acceptent ; un seul refus suffit à dire non ; « 1 sur 2 ont accepté » en attendant). Quand c’est
tranché, la personne est prévenue ; chez les autres décideurs, la demande se ferme et dit qui a
tranché.

## Existant à connaître

- `toolCall` avec verdict `ask` et statut `pending` ; `runs.decide` (`dispatch.ts`,
  `decideAndReply`) ; boutons natifs d’accord dans les adaptateurs Gateway
  (`GatewayApprovalAction`) ; `notify.ts` (`notifyMember`).
- Aujourd’hui : `apps/server/src/panel/activity.ts`, `apps/web/src/panel/` (D-291).

## Conception (tranchée)

- **Réglage du rôle** : `approvers` (liste de rôles qui tranchent, par défaut Propriétaire et
  Admin) et `approvalMode` (`first` | `all`), dans le même JSON que la PR 3.
- **Décideurs** d’une demande = membres de ces rôles, sauf le demandeur. Aucun décideur → refus
  expliqué.
- **Votes** : table `approval_vote` (`toolCallId`, `memberId`, `decision`, `at`, unique par
  couple). `first` : le premier vote clôt. `all` : clôt à l’unanimité, ou au premier refus. Clôture
  atomique (transaction) : deux réponses simultanées ne décident pas deux fois.
- **Livraison** : `notifyMember` vers chaque décideur relié à une messagerie, plus Aujourd’hui.
  Après clôture, message de suivi aux autres (« Tranché par Julien ») et à la personne.
- **Expiration** : 7 jours sans clôture → refus, la personne est prévenue.
- Chaque vote et la clôture vont au journal (PR 2).

## Tests

- Premier qui répond : deux décideurs, le premier « Autoriser » exécute, le second voit
  « Tranché par … ».
- Commun accord : un accepte (rien ne part), le second accepte (ça part) ; variante avec un refus.
- Votes simultanés : une seule exécution.
- Le demandeur, même admin, ne peut pas trancher sa propre demande.
- Expiration.
