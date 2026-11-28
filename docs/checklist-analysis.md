# Checklisten-Analyse: Was die App ausfüllen muss

Kurzfassung für Menschen. Die vollständige Analyse mit allen Item-IDs, Optionen, Quellen pro Feld, Foto-Slots und Output-Format (für Agents, Tests und Prompt-Design) steht in **[checklist-analysis-detailed.md](./checklist-analysis-detailed.md)**.

**Die Checkliste selbst, Frage für Frage im Klartext:** [checklist-plain.md](./checklist-plain.md).

Grundlage: `data/reonic/checklist.example.en.json` und `data/reonic/checklist.types.ts`. Gegenstück für die Gespräche: [transcript-analysis.md](./transcript-analysis.md).

## So ist eine Checkliste aufgebaut

```
Checkliste → Block → Segment → Item → (Parts: Optionen oder Foto-Slots)
```

| Item-Typ | Was wir tun |
|---|---|
| Radio | eine Option wählen oder leer lassen |
| Checkbox | alle passenden Optionen anhaken |
| Freetext | kurzen Text schreiben |
| Image | Fotos in Slots einsortieren (jeder Slot ist eine eigene Aufgabe) |
| Signature | **nie** ausfüllen, das macht ein Mensch |
| Title, Description | nichts, aber nützlicher Kontext |

Felder können per Bedingung ein- oder ausgeblendet werden („nur zeigen, wenn Option X angehakt ist“). Ausgeblendete Felder werden nicht ausgefüllt.

## Die Beispiel-Checkliste in Zahlen

| | |
|---|---|
| Blöcke | 4: PV, Wärmepumpe, 2 × Netzbetreiber-Anmeldung (PV und WP) |
| Segmente | 9 |
| Items | 76 (20 Radio, 16 Freitext, 16 Foto, 3 Checkbox, 7 Unterschrift, 14 nur Anzeige) |
| Foto-Slots | 18 |
| Pflichtaufgaben | 33, davon 7 Unterschriften → **26 kann die App erledigen** |

## Was wir sammeln müssen

**Fotos (18 Slots):** Gerüstfläche · Dachflächen mit und ohne Belegung · Ziegel nah · offener Zählerschrank · Zähler 1.8.0 und 2.8.0 · Hausanschlusskasten (geschlossen) · Heizung + Typenschild · Solarthermie · WP-Standort innen und außen (mit Umgebung) · Wanddurchbruch innen und außen · Vollmacht.

**Aus dem Gespräch:** kWp-Wunsch, Energiemanagement, Zeitplan, Konkurrenzangebot, Wünsche, Denkmalschutz, Eigentum, Dachneigung, Warmwasser, Durchgangsmaße, Geburtsdatum, §14a-Modul, Steuerbox.

**Aus beidem (hier entstehen Konflikte):** Ziegelart, Zählerschrank-Tausch, Gerüst, Warmwasser, Solarthermie, Abstand zum Nachbarn, Bestands-PV, Zählernummer, Objektart, Zähler zusammenlegen oder wechseln.

**Nur aus Fotos:** Asbest (Faserzement-Wellplatten) und der Foto-Qualitätscheck (Reflexion, Helligkeit, Finger, Blickwinkel).

## Die 7 Stolpersteine der Checkliste

1. **Antworten sind IDs.** Radio und Checkbox speichern die ID der Option, nicht den Text.
2. **Pflicht heißt nicht wichtig.** Die Netzbetreiber-Blöcke haben **null** Pflichtfelder, obwohl Zählernummer und Vollmacht für die Anmeldung unverzichtbar sind. Die Lücken-Erkennung darf sich nicht nur auf „required“ stützen.
3. **Doppelte Felder.** Geburtsdatum, §14a, Steuerbox, Zählernummer, Zählerort, Zählerfoto und Vollmacht kommen in der PV- und der WP-Netzanmeldung vor. Einmal ermitteln, an beiden Stellen eintragen.
4. **Versteckte Bedingungen.** Die Beispiel-Checkliste nutzt keine einzige Bedingung, aber viele Felder hängen trotzdem voneinander ab: kein Solarthermie-Foto ohne Solarthermie, kein 2.8.0-Foto ohne Einspeisung, keine zweite Zählernummer ohne Zusammenlegung. Ohne diese Regeln meldet die App falsche Lücken.
5. **Optionen passen nicht immer.** Es gibt kein „Reihenhaus“, nichts über 15 kWp und nichts über 12 Monate. Dann `needs_human` statt Raten.
6. **Unklare Felder.** „Meter cabinet number“ ist Pflicht, aber es ist unklar, was gemeint ist. Beim Reonic-Team nachfragen.
7. **Zwei Unterschriften im WP-Innenbereich** sind kein Fehler: eine vom Kunden, eine vom Berater.

## Was das für die Pipeline heißt

- **Checkliste generisch einlesen** und pro Segment abarbeiten, damit auch andere Checklisten funktionieren (Stretch-Goal).
- **Fotos zuerst klassifizieren** (Dach, Ziegel, Zählerschrank, Zähler, Heizung, Typenschild, WP-Standort usw.), dann in die 18 Slots sortieren. Ein Foto darf in mehrere Slots.
- **Pro Feld festlegen, welche Quelle gewinnt:** Foto oder Messung vor Aussage, Berater vor Kunde, später vor früher.
- **Pro Feld und pro Foto-Slot einen Status** liefern: `filled`, `missing`, `conflict`, `needs_human`, `not_applicable`.
- **Fortschritt messen:** „X von 33 Pflichtaufgaben automatisch erledigt“ ist eine starke Zahl für die Demo.
