# PR 8 : suites d’un document (calendrier, rappels, e-mails)

Branche `feat/people-follow-ups` depuis `dev` après les PR 3, 4 et 6. L’envoi d’e-mails touche aux
secrets (jetons) : l’orchestrateur fait cette partie.

## But (ce que Teo voit)

Carte « Je m’occupe de la suite ? » dans Aujourd’hui (pas d’écran à part), avec une case par action. Un document arrive (« Courrier CAF – pièce manquante ») :
l’agent en tire les informations avec leur confiance (pour qui, quoi, échéance, adresse de
réponse), puis :
- **ajoute l’échéance au calendrier** de la personne : fait seul si la permission `calendar` est
  « Oui » et que l’information est sûre ;
- **prévoit un rappel** par sa messagerie (`remind`) ;
- **rédige un e-mail** avec la pièce jointe trouvée dans la bibliothèque, envoyé selon `mailsend`
  (« Avec accord » → PR 4). Boutons Envoyer, Modifier, Ne pas envoyer.
Les propositions arrivent dans Aujourd’hui et dans la messagerie de la personne. Tout va au
journal.

Chaque carte se répond aussi **en texte libre** (« Ou réponds avec tes mots… », comme les
questions d’Aujourd’hui) : la réponse part dans le fil d’origine et l’agent l’interprète
(« les charges passent à 110 € à partir de mars »).

### Modèles et habitudes (écran « Quittances » de la maquette, demandé le 2026-12-20)

Exemple de Teo : il loue un appartement.
1. Il ajoute « Modèle de quittance » à la bibliothèque. L’agent reconnaît un **modèle** lié à une
   personne (le locataire, sa fiche, son e-mail, le montant) et propose une **habitude** : rappel
   le 1er du mois, surveillance du virement dans les e-mails de la banque, quittance remplie et
   envoyée au locataire une fois payé. Un clic « Mettre en place » (ou une réponse écrite).
2. Le 1er : carte dans Aujourd’hui et message sur la messagerie (« le loyer de Paul Girard,
   650 €, est attendu »), boutons « C’est payé », « Pas encore », ou texte.
3. Virement vu dans un e-mail de la banque : quittance du mois préparée, carte « J’envoie la
   quittance de janvier ? » avec l’aperçu.
4. À tout moment, « envoie la quittance stp » dans felis ou sur une messagerie suffit : l’agent
   retrouve le destinataire par la fiche et le modèle lié, remplit le mois et le montant, envoie.
L’habitude apparaît dans la fiche du locataire et dans Workflows (Modifier, Arrêter) ; chaque
envoi va au journal.

## Existant à connaître

- Agenda : `calendarEntry` (`apps/server/src/db/calendar-schema.ts`), CalDAV et Google Calendar
  (`apps/server/src/proactive/caldav.ts`, `google-calendar.ts`), `apps/server/src/api/agenda.ts`.
- Rappels et planification : `schedule`, `plannedEvent` (`proactive-schema.ts`),
  `proactive/scheduler.ts`.
- E-mail en lecture seulement : capteurs `gmail.ts` (jetons Google, `google-tokens.ts`) et
  `imap.ts`.

## Conception (tranchée)

- **Extraction** : sortie structurée (zod) avec une confiance par champ ; une information sous
  90 % n’est pas utilisée sans confirmation (question de la PR 5).
- **Calendrier** : l’agenda relié de la personne s’il existe (CalDAV, Google), sinon une entrée
  felis à son nom.
- **Rappel** : une entrée `schedule` qui envoie un message Gateway à la personne.
- **Envoi d’e-mails** (nouveau) : depuis la boîte de la personne. Google : envoi par l’API Gmail
  (portée d’envoi ajoutée à la connexion, avec consentement) ; IMAP : SMTP du même compte,
  identifiants au coffre. Action `mail.send` dans `authorize()` avec la permission `mailsend` du
  demandeur ; le corps et la pièce jointe sont montrés à qui tranche. Jamais de secret dans le
  contexte du modèle (règle 3).
- **Habitude = workflow** (D-081) écrit par l’agent avec `draft_workflow` et accepté par le clic
  « Mettre en place » : déclencheur planifié (`schedule`, le 1er du mois) et déclencheur e-mail
  (capteurs `gmail.ts` / `imap.ts`, filtre sur l’expéditeur de la banque et le nom du locataire).
  Pas de nouveau moteur. Le workflow porte `personId` et `templateDocId` pour s’afficher dans la
  fiche.
- **Modèle** : un document de la bibliothèque marqué `template`, lié à une personne (PR 6). Champs
  à remplir repérés par l’agent à l’ajout (mois, montants, dates) et gardés dans le workflow.
  Remplissage d’un `.docx` avec `docxtemplater` (MIT, la mise en page est gardée) ; conversion en
  PDF par LibreOffice sans interface sur l’ordinateur des agents (`felis-computer`) s’il y en a
  un, sinon envoi du `.docx`. Un modèle en texte ou Markdown est rempli directement. Dépendance
  à noter dans `docs/decisions.md` au début de la PR.
- **« envoie la quittance stp »** : un outil `template.send` (via `authorize()`, action
  `mail.send`) qui prend l’habitude, remplit le modèle pour la période en cours et envoie ;
  l’agent le trouve parce que les habitudes de la personne sont listées dans le contexte
  dynamique (pas dans le prompt système).
- Aucun paiement : l’agent constate un virement, il n’en fait jamais.

## Tests

- Document avec échéance sûre → entrée de calendrier et rappel créés, entrées de journal.
- Adresse de réponse à 88 % → e-mail proposé, pas envoyé.
- `mailsend` « Avec accord » → accord routé (PR 4), envoi après accord ; « Non » → pas de
  proposition d’envoi.
- Habitude « quittance » : le 1er (horloge simulée) → question ; e-mail de banque simulé dans une
  vraie boîte IMAP de test → quittance remplie (vrai `.docx` rempli, champs vérifiés) et carte ;
  « envoie la quittance stp » → envoi au locataire de la fiche, entrée de journal.
- Envoi SMTP contre un vrai serveur de test local (paquet de serveur SMTP de test, pas un mock
  maison).
