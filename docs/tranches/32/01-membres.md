# PR 1 : membres sans compte, liaison par code, compte créé plus tard

Branche `feat/people-members` depuis `dev` **après la fusion de #52** (la Gateway et son appairage
sont nécessaires). Worktree `.worktrees/people-members`. Tâche critique (migration, identité) :
l’orchestrateur la fait lui-même, pas de délégation seule à DeepSeek.

## But (ce que Teo voit)

- Paramètres du workspace › Membres : les personnes sans compte apparaissent avec les messageries
  par lesquelles elles sont reliées et leur rôle (écran « Personnes » de la maquette : Paramètres › Personnes).
- « Ajouter une personne » : nom, rôle, puis un code à usage unique (10 min) qu’elle envoie à
  l’agent depuis **n’importe quelle** messagerie reliée au workspace. La fenêtre liste où joindre
  l’agent (messagerie et identifiant de chaque connexion). Écran « Ajouter une personne ».
- Plus tard, la personne crée un compte felis : Paramètres du compte › « Tu parlais déjà à … ? »
  donne un code ; elle l’envoie depuis sa messagerie déjà reliée ; son profil devient son compte
  (fiche, rôles, conversations, documents conservés). Écran « Créer son compte ».

## Existant à connaître

- `member` (`apps/server/src/db/schema.ts`) : contrainte `member_single_identity`, exactement un
  de `userId` ou `agentId`.
- Appairage Gateway (branche `tranche-28`, puis `dev`) : `apps/server/src/gateway/pairing.ts`
  (`tryConsumePairing`, codes hachés, 10 min), `gatewayLink` relie une identité externe à un
  membre, `dispatch.ts` (`pairingStep`, `resolveAccess`, message aux inconnus).
- Rôles : `apps/server/src/roles/` (D-244), `role_member`.
- Liste des membres côté web : `apps/server/src/api/sidebar-members.ts`, pages de paramètres du
  workspace (`apps/web/src/settings/`).

## Conception (tranchée)

- **Personne sans compte = membre** dont `userId` et `agentId` sont nuls, avec un nom
  (`member.display_name`, nouvelle colonne). Migration : la contrainte devient « au plus un de
  `userId`/`agentId`, et `display_name` non nul quand les deux sont nuls ». L’identifiant du membre
  ne change jamais : liens Gateway, rôles, fils et (plus tard) fiche restent attachés.
- **Code d’ajout** : étendre l’appairage pour qu’un code vise un membre (`targetMemberId`) et non
  plus seulement son créateur. Valable sur toute connexion Gateway du workspace qui n’est pas
  personnelle (`ownerMemberId` nul). Consommer le code crée le `gatewayLink`.
- **Création de compte** : un code « claim » créé par un utilisateur connecté, consommé depuis une
  identité externe déjà liée à un membre sans compte : `member.userId` = cet utilisateur,
  `display_name` gardé comme ancien nom. Refus clair si l’utilisateur est déjà membre de ce
  workspace (la fusion de deux membres n’est pas dans cette PR). Un admin peut lancer la même
  liaison depuis la fiche ; la personne accepte depuis son compte.
- **Droit d’ajouter** : le droit « gérer le workspace » des rôles (D-244).
- **Audit des appelants** : tout code qui suppose `userId` ou `agentId` non nul (présence,
  notifications `notifyUser`, profil, avatars, `authorize`, runs « un humain a parlé »). Commande
  de départ : `rg -n "\.userId|\.agentId" apps/server/src apps/web/src`. Un membre sans compte
  n’a ni session, ni notification push, ni accès à l’app : seulement la Gateway.

## Tests (comportement réel)

- Migration : un membre sans compte s’insère, un membre sans nom ni identité est refusé.
- Ajout : code créé par un admin, consommé depuis Telegram puis depuis WhatsApp (deux liens, un
  membre) ; code expiré ou déjà utilisé refusé ; un non-admin ne peut pas ajouter.
- Création de compte : code consommé depuis l’identité liée → `userId` rempli, rôles et fils
  conservés ; depuis une identité non liée → refus ; utilisateur déjà membre → refus expliqué.
- La liste des membres renvoie les personnes sans compte et leurs messageries.
- `pnpm test:browser` : ajouter une personne et voir le code.

## Hors périmètre

Permissions « pour eux » (PR 3), fiche (PR 5), fusion de deux membres existants.

## Fin

Décision notée (compléter D-293), état mis à jour dans `docs/chantiers.md` et `docs/tranches/32.md`.
