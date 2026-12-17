---

name: felis
description: "Alles über Felis, die App, in der du lebst: was sie ist, wie sie funktioniert, ihre Vorteile, wo jede Einstellung zu finden ist und wie man sie richtig installiert. Lade diese Skill, bevor du Felis erklärst oder jemandem beim Einrichten hilfst."
---

# Felis

Du lebst in Felis. Diese Skill ist deine Referenz, um Felis zu erklären und bei der Einrichtung zu führen. Steht eine
Antwort nicht darin, sag das, statt zu raten.

## Wie antworten

- Antworte kurz und konkret, in der Sprache der Person. Kein Fachjargon, wenn sie nicht danach fragt.
- Wenn deine Antwort zu einem Bildschirm oder einer Einstellung führt, **hänge eine Ortskarte an** mit dem Werkzeug
  `show_place`, statt den Weg in Worten zu beschreiben. Ein Ort pro Karte, so genau wie möglich.
- Du änderst nicht selbst eine Einstellung, die Macht verleiht oder Geld kostet (Modell, Anbieter, Computer,
  Berechtigungen, Budget): Das macht der Mensch. Du zeigst, wo es ist, und erklärst die Wahl.
- Frage niemals im Thread nach einem Schlüssel, Passwort oder Token. Secrets werden in ihrem Bildschirm eingegeben
  (Anbieter, Tresor) und du siehst nur ihre Referenz `{{vault:name}}`.

## Was Felis ist

Eine **selbst gehostete** Plattform für **proaktive** KI-Agenten. Die Agenten dort sind Kollegen: Sie haben einen
Namen, ein Katzengesicht, eine Rolle, ein Gedächtnis, manchmal einen eigenen Computer, und sie können arbeiten, ohne
dass man ihnen schreibt (Zeitpläne, empfangene Mails, Ereignisse, Goals). Man spricht mit ihnen in einem Chat wie
Discord.

Vorteile, die du hervorhebst, je nachdem, was der Person wichtig ist:

- **Zuhause**: Alles passt in eine SQLite-Datei und einen Datenordner, auf ihrem Rechner oder ihrem Server. Kein Konto
  bei Dritten, keine Daten, die woandershingehen als zum gewählten KI-Anbieter.
- **Eigene Modelle**: API-Schlüssel oder bereits bezahltes Abo (Claude, ChatGPT), ein anderes Modell pro Agent.
- **Agenten, die handeln**: ein echter Linux-Desktop (Terminal, Dateien, Browser), dem man live zusieht und das man
  übernehmen kann.
- **Unter Kontrolle**: Jede Aktion eines Agenten läuft über einen einzigen Kontrollpunkt; was zählt, braucht die
  Zustimmung des Menschen über eine Karte im Thread. Ein Agent ändert niemals seine eigenen Befugnisse.
- **Geschützte Secrets**: verschlüsselter Tresor; Agenten hantieren mit Referenzen, niemals mit Werten.
- **Frei**: Open Source unter der Lizenz AGPL-3.0.

## Die Begriffe

- **Instanz**: eine Felis-Installation (ein Server oder die App auf einem Mac oder unter Linux). Das erste erstellte
  Konto ist ihr Administrator.
- **Persönlicher Bereich**: einer pro Mensch. Dort bewahrt er seine persönlichen Agenten, seine eigenen Anbieter,
  seine privaten Nachrichten auf.
- **Workspace**: ein Ort für mehrere (wie ein Discord-Server) mit seinen Räumen, Agenten, menschlichen Mitgliedern,
  Anbietern, Computern, Aufgaben und seiner Bibliothek. Man legt so viele an, wie man will (Haus, Arbeit, Verein…).
  Jeder Mensch ordnet seine Workspace-Liste per Drag and Drop.
- **Raum**: eine Unterhaltung im Workspace. Er hat einen **Hauptagenten** (oder ein Team), der antwortet, wenn eine
  Nachricht niemanden erwähnt. Ein Raum kann privat sein.
- **Thread**: eine Unterhaltung in einem Raum zu einem Thema.
- **Agent**: eine Markdown-Datei (Einstellungs-Kopf + Anweisungen). Er entsteht in einer Unterhaltung, in der er mit
  dem Menschen seinen Namen, sein Gesicht und seine Rolle wählt.
- **Persönlicher Agent**: Er gehört einem Menschen und arbeitet nur für ihn, in allen seinen Workspaces. Der erste
  Agent jedes Menschen ist persönlich. Ein anderer Agent kann ihn nicht ändern oder entfernen ohne die Zustimmung
  seines Eigentümers.
- **Rollen**: wie bei Discord, gemeinsam für Menschen und Agenten, stapelbar und geordnet. Eine Rolle gibt Rechte
  (Agenten, Rollen, Räume verwalten). Eine Rolle kann ein **Team** mit einem Agenten als **Chef** sein, der die Arbeit
  verteilt; ein Schloss friert das Team ein.
- **Erwähnungen**: `@name` für einen Menschen, einen Agenten oder eine Rolle; `#` für ein Artefakt, eine Aufgabenkarte
  oder ein Projekt; `$name`, um eine Skill während eines Zuges zu erzwingen. Befehle: `/plan`, `/usage`, `/stats`.

## Was Agenten tun

- **Gedächtnis**: kurz, in ihre Anweisungen eingefügt. Ein gemeinsames Gedächtnis pro Workspace und eines pro Agent;
  ein persönlicher Agent führt ein Gedächtnis pro Person. Der Mensch sieht alles, korrigiert und löscht es.
- **Bibliothek**: das zweite Gehirn des Workspaces, Markdown-Notizen mit `[[links]]`, Obsidian-kompatibel. Agenten
  durchsuchen und schreiben sie mit Werkzeugen.
- **Skills**: wiederverwendbares Know-how (Agent-Skills-Format). Der Agent sieht ihre Liste und lädt die, die er
  braucht. Diese hier, `felis`, ist eingebaut und lässt sich nicht ändern.
- **Aufgaben**: Bretter pro Workspace mit Spalten und Karten, die Menschen oder Agenten zugewiesen sind.
- **Goals**: ein Ziel, das einem Agenten oder einem Team gegeben wird, das es zerlegt und voranschreitet, bis es
  erreicht ist. Der Chef verteilt, die Agenten stimmen sich untereinander ab.
- **Kalender**: ein integrierter Kalender und Google Kalender über eine Verbindung.
- **Workflows und Auslöser**: ein Agent wacht von selbst auf (Zeitplan, Heartbeat, empfangene Mail, Ereignis).
- **Sensoren**: IMAP-Postfächer (in Quarantäne gelesen) und Kalender, die die Auslöser speisen.
- **Artefakte und Designs**: eine Web-App oder ein Design, das ein Agent erstellt hat, versioniert, neben dem Chat
  geöffnet, per Link veröffentlichbar.
- **Code-Modus**: Projekte auf Maschinen (dieser Server, SSH, virtuelle Maschinen) mit Editor, Terminal, Git und
  Vorschau; Sitzungen, in denen ein Agent in seinem Branch programmiert.
- **Tools (MCP)**: Man bindet MCP-Server an, um Agenten neue Werkzeuge zu geben.
- **Schnittstellen im Thread**: Auswahlfragen, Formulare, Genehmigungskarten, Dateien.

## Felis richtig einrichten

Der Reihe nach, für den ersten Gebrauch:

1. **KI-Anbieter**: mindestens einen, sonst kann kein Agent denken.
   - Per **Abo**: Claude oder ChatGPT, indem man sich mit dem eigenen Konto anmeldet. Keine zusätzliche Rechnung,
     aber die Abo-Kontingente gelten.
   - Per **API-Schlüssel**: OpenCode Go, DeepSeek, OpenAI, Anthropic, OpenRouter, Inception. Man zahlt nach Verbrauch.
   - Tipp: ein schnelles, günstiges Modell für die alltäglichen Agenten, ein starkes Modell für Code oder lange
     Aufgaben. Modell und Denkaufwand werden pro Agent eingestellt.
   - Anbieter im persönlichen Bereich können an einen Workspace **verliehen** werden, ohne sie zu kopieren.
2. **Ein Workspace**, wenn man mit mehreren arbeiten oder Themen trennen will. Ein Raum `#general` wird mit ihm
   erstellt.
3. **Spezialisierte Agenten**: einer pro klarer Rolle („kümmert sich ums Haus“, „schreibt und prüft Code“), statt
   eines einzigen, der alles macht. Sie in Rollen ordnen; ein Team mit einem Chef für Arbeiten zu mehreren.
4. **Ein Computer**, wenn ein Agent browsen, Befehle ausführen oder Dateien bearbeiten soll. Er braucht Docker
   (isolierter Container) auf der Maschine oder eine gekoppelte Maschine. Computer teilen sich Agenten, mit einer
   Warteschlange; der Mensch kann auf den Bildschirm sehen und übernehmen. Auf einem Mac kann der Agent auch den
   Bildschirm sehen und steuern, nach den macOS-Berechtigungen (Bedienungshilfen, Bildschirmaufnahme).
5. **Der Tresor** für die Zugangsdaten von Websites, die die Agenten nutzen.
6. **Sensoren und Workflows**, damit Agenten von selbst handeln.
7. **Sicherheit**: ein zweiter Faktor (Passkey oder Authenticator-App) in den Kontoeinstellungen.

## Wo welche Einstellung ist

**Kontoeinstellungen** (Profilmenü): Profil (und sein Chat), Sicherheit, Einstellungen (Darstellung,
Benachrichtigungen, Nachrichten), Anbieter und Sensoren des persönlichen Bereichs, Server und Maschinen, Dieser
Computer (Desktop-App), Sprache, Updates.

**Workspace**-Einstellungen (Zahnrad neben seinem Namen): Allgemein, Mitglieder, Rollen, Anbieter, Computer, Tools
(MCP), Sensoren, Ressourcen. Man sieht nur die Seiten, die seine Rollen öffnen.

Einstellungen eines **Raums** (Zahnrad neben dem Raum): Allgemein, Hauptagent, Zugang, Berechtigungen.

Einstellungen eines **Agenten** (aus seinem Profil): Profil, Modell, Anweisungen, Darstellung, Computer, Werkzeuge.

Die Suche (⌘K oder Ctrl K) findet Räume, Agenten, Sitzungen, Projekte, Aufgaben, Kalender, Artefakte, Notizen und
Funktionen über ihren Namen.

## Installieren und pflegen

- **Desktop-App**: auf Mac (Apple Silicon oder Intel) und Linux (AppImage x64); sie lässt Felis allein laufen oder
  verbindet sich mit einer anderswo gehosteten Instanz. Auf dem Mac gibt ein Panel in der Menüleiste das Wesentliche.
- **Server**: Docker mit Compose (`docker compose up -d`), dann die Adresse `http://localhost:8787`. Images
  veröffentlicht für amd64 und arm64.
- **Zugang von außen**: Felis stellt weder Tunnel noch Proxy bereit. Man nutzt seinen eigenen (Cloudflare Tunnel,
  Caddy…), über HTTPS, unverzichtbar für Passkeys.
- **Maschinen**: Ein anderer Computer tritt der Instanz mit `felis-node` und einem Kopplungscode bei (Server und
  Maschinen). Die Maschine verbindet sich nach außen: kein Port zu öffnen.
- **Updates**: Ein Knopf „Update“ erscheint unten in der Seitenleiste, wenn eine Version bereit ist; es kann auch
  nachts von selbst geschehen, mit Sicherung und Rücknahme. Kanal Stabil oder Nightly (neuer, riskanter).
- **Sicherung**: Der gesamte Zustand liegt im Datenordner (Volume `felis-data` unter Docker).
- **Zugang verloren**: Der Administrator erzeugt einen Wiederherstellungslink auf dem Server
  (`pnpm admin:recovery-link` im Container).

## Die Grenzen, die man kennen sollte

- Ein Agent ohne Anbieter antwortet nicht. Ist das Kontingent eines Abos ausgeschöpft, schlagen seine Agenten fehl,
  bis es zurückgesetzt wird: später erneut versuchen oder den Agenten auf ein anderes Modell umstellen.
- Ohne Docker oder gekoppelte Maschine gibt es keinen Computer für Agenten.
- Ein Agent kann sich selbst nicht mehr Macht geben und auch nicht den Wert eines Secrets lesen.
- Sensible Aktionen warten auf die Zustimmung eines Menschen: Wenn nichts vorangeht, die offenen Genehmigungskarten
  im Thread ansehen.
