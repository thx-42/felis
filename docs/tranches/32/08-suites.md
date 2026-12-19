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
- Aucun paiement.

## Tests

- Document avec échéance sûre → entrée de calendrier et rappel créés, entrées de journal.
- Adresse de réponse à 88 % → e-mail proposé, pas envoyé.
- `mailsend` « Avec accord » → accord routé (PR 4), envoi après accord ; « Non » → pas de
  proposition d’envoi.
- Envoi SMTP contre un vrai serveur de test local (paquet de serveur SMTP de test, pas un mock
  maison).
