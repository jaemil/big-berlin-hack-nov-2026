# Die Checkliste im Klartext

Die Beispiel-Checkliste `data/reonic/checklist.example.en.json` (Typ `h360Offer`), ohne IDs und Formatierung, auf Deutsch.
Analyse: [checklist-analysis.md](./checklist-analysis.md) (kurz) und [checklist-analysis-detailed.md](./checklist-analysis-detailed.md) (mit IDs, Quellen und Regeln pro Feld).

Legende:
- 📷 Foto-Slot
- ✍️ Unterschrift (füllt die App nie aus)
- `A | B` eine Option wählen (Radio)
- `☐` mehrere Optionen möglich (Checkbox)
- `*` Pflichtfeld

Insgesamt rund 40 echte Fragen und 18 Foto-Slots.

## Block 1: PV

### PV: Kundenwünsche
- Gewünschte Anlagengröße?* `< 5 | 5–7 | 7–10 | 10–15 kWp | so viel wie möglich`
- Smart Energy Management?* `Ja | Nein`
- Wann umsetzen?* `ASAP | in 2–3 | 4–6 | 6–12 Monaten`
- Konkurrenzangebot erhalten?* `Ja | Nein`
- Sonstige Wünsche (Freitext)

### PV: Gebäude & Gerüst
- Denkmalschutz?* `Ja | Nein`
- Eigentum?* `Eigentümer + selbst bewohnt | nur Eigentümer | kein Eigentümer`
- Gerüst möglich?* `Ja | Nein`
- 📷 Gerüstfläche, jede Seite, die eins braucht*
- Weitere Gebäudeinfos (Freitext)
- ✍️ Unterschrift Berater*

### PV: Dach
- 📷 Dachflächen mit Belegung*
- 📷 Dachflächen ohne Belegung*
- Dachneigung (Freitext)
- Ziegelart?* `Biberschwanz | Flachziegel | Hohlpfanne | Frankfurter Pfanne | Andere`
- 📷 Ziegel nah*
- ✍️ Unterschrift Berater*

### PV: Zählerschrank
- 📷 Zählerschrank offen*
- Tausch nötig?* `Ja | Nein | Unsicher`
- Zählerschrank-Nummer* (Freitext, Bedeutung unklar → Reonic fragen)
- ✍️ Unterschrift Berater*

## Block 2: Wärmepumpe

### WP: Warmwasser
- Wie wird Warmwasser bereitet? `☐ Speicher ☐ Durchlauferhitzer`
- Solarthermie vorhanden?* `Ja | Nein`
- 📷 Solarthermie von außen*
- Weitere Infos zum Warmwasser* (Freitext)
- ✍️ Unterschrift Berater*

### WP: Innen
- 📷 Bestehende Heizung*
- 📷 Typenschild der Heizung*
- Engster und niedrigster Durchgang zum Aufstellraum* (Maße)
- 📷 Aufstellort der Inneneinheit*
- 📷 Wanddurchbruch innen*
- Sonstiges zum Heizraum (Freitext)
- ✍️ Unterschrift Kunde*
- ✍️ Unterschrift Berater*

### WP: Außen
- 📷 Standort Außengerät mit Umgebung*
- 📷 Wanddurchbruch außen*
- Abstand zum Nachbargebäude?* `> 50 | 20–50 | 10–20 | 5–10 | < 5 m`
- Sonstiges zum Außenbereich (Freitext)
- ✍️ Unterschrift Berater*

## Block 3: Netzbetreiber-Anmeldung PV

In diesem Block ist kein Feld Pflicht. Für die Anmeldung beim Netzbetreiber werden Zählernummer, Zählerfoto und Vollmacht trotzdem gebraucht.

**Kundendaten**
- Geburtsdatum (der Person mit dem Stromvertrag)
- Reduzierte Netzentgelte nach § 14a EnWG? `Modul 1 | Modul 2`
- Anbindung an die Steuerbox? `EEBUS (digital) | Relaiskontakt`
- Bestehende PV inkl. Balkonkraftwerk? `Ja | Nein`
- Details der Bestandsanlage: kWp, Wechselrichter, Baujahr (Freitext)

**Zähler**
- Zählernummer
- Zählerort
- Bei Zusammenlegung: beide Zählernummern
- Objektart? `Einfamilienhaus | Mehrfamilienhaus | Doppelhaushälfte | Wohnung | Scheune | Garage | Carport`
- Zähler zusammenlegen? `Ja | Nein`
- Zählerwechsel nötig? `Ja | Nein`

**Planungsunterlagen**
- 📷 Zähler 1.8.0 (Nummer + Stand lesbar)
- 📷 Zähler 2.8.0 (Einspeisung, falls vorhanden)
- 📷 Hausanschlusskasten, geschlossen, PV-Aufkleber sichtbar
- 📷 Vollmacht (inkl. IBAN, BIC, Bank, Kontoinhaber)
- Foto-Qualitätscheck: `☐ keine Reflexionen ☐ richtige Helligkeit ☐ keine Finger, Schatten oder Gegenstände ☐ wichtige Bereiche aus mehreren Winkeln`

## Block 4: Netzbetreiber-Anmeldung WP

Auch hier ist kein Feld Pflicht. Die meisten Felder sind identisch mit Block 3: einmal ermitteln, an beiden Stellen eintragen.

- Geburtsdatum
- § 14a EnWG? `Modul 1 | Modul 2`
- Steuerbox? `EEBUS | Relaiskontakt`
- Zählernummer
- Zählerort
- Zähler beantragen? `Ja | Nein` (das einzige neue Feld)
- 📷 Zähler 1.8.0
- 📷 Vollmacht
- Foto-Qualitätscheck (wie Block 3)
