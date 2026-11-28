# Checklisten-Analyse: Detailfassung (für Agents)

Menschenlesbare Kurzfassung: [checklist-analysis.md](./checklist-analysis.md).
Gegenstück für die Gespräche: [transcript-analysis-detailed.md](./transcript-analysis-detailed.md). Die Codes `K1–K10` (Konfliktarten) und `F1–F21` (Domänen-Flags) beziehen sich auf diese Datei.

Diese Datei ist als Arbeitsgrundlage für Agents gedacht: Datenmodell, Prompt-Design, Foto-Zuordnung, Output-Format und Evaluierung. Sie beschreibt, wie eine Reonic-Checkliste aufgebaut ist, was in jedem Feld der Beispiel-Checkliste stehen muss und aus welcher Quelle der Wert kommt.

## 0. Konventionen

- **Quellen:** `data/reonic/checklist.types.ts` (Schema), `data/reonic/checklist.example.en.json` (Beispiel-Checkliste, leeres Template), Track-Kontext `data/track-media/ad07e4f51869.md` (Abschnitt 5 „The checklist“).
- **Item-Referenz:** `[e38f2040]` = die ersten 8 Zeichen der Item-`id`. **Part-Referenz:** `[e38f2040/b6059c47]` = Item-Präfix / Part-Präfix. Alle 162 IDs (Items und Parts) sind über die ersten 8 Zeichen eindeutig.
- **Pflicht:** `*` = `required: true`. Bei Radio, Freetext und Signature hängt `required` am Item, bei Checkbox und Image am einzelnen Part.
- **Primärquelle** (Spalte „Quelle“ in Abschnitt 3):
  - `G` = Gespräch (Transkript oder Sprachnotiz)
  - `F` = Foto (Vision oder OCR)
  - `G+F` = beide Quellen, Abgleich nötig (Konfliktkandidat)
  - `D` = Dokument (Vollmacht, Rechnung, Datenblatt)
  - `–` = nicht befüllen
- **Statuswerte**, wie in der Transkript-Analyse: `filled`, `conflict`, `needs_human`, `missing`, `not_applicable`.

---

## 1. Das Schema (`checklist.types.ts`)

### 1.1 Baum

```
Checklist { name?, type: ChecklistParentType, blocks[] }
 └─ ChecklistBlock   { name, textColor, backgroundColor, conditionalAction?, segments[] }
     └─ ChecklistSegment { name, textColor, backgroundColor, conditionalAction?, items[] }
         └─ ChecklistItem  { id, type, conditionalAction?, … }   (discriminated union über `type`)
             └─ parts[]    nur bei Checkbox, Radio, Image
```

- Alle Arrays sind in Anzeigereihenfolge.
- `type` der Beispiel-Checkliste: **`h360Offer`** (Angebotsphase, Haus). Es gibt 9 Typen: `{h360,b360,electrical} × {Request,Offer,Installation}`.
- `name` fehlt in der Beispiel-Checkliste (niemand hat sie benannt).
- Ein **Segment** wird als Ganzes abgeschlossen, sobald alle Pflicht-Tasks erledigt sind (ausgefüllt **oder** als „nicht zutreffend“ markiert).

### 1.2 Item-Typen und was die Pipeline liefert

| Typ | Tasks | `required` an | Wert, den wir liefern | Hinweise |
|---|---|---|---|---|
| `Radio` | 1 pro Item | Item | genau eine `partId` oder `null` | `isDropdown` ist nur Darstellung |
| `Checkbox` | 1 **pro Part** | Part | Liste von `partId`s | Jeder Haken ist ein eigener Task |
| `Freetext` | 1 pro Item | Item | String (Markdown) | `rows`, `isSingleLine` geben die erwartete Länge vor. In der Beispiel-Checkliste ist überall `isSingleLine: false`, `rows: 3`. |
| `Image` | 1 **pro Part (Slot)** | Part | Liste von Dateien pro `partId` | `maxAttachments` 1–50 (hier immer 10). `allowedAttachmentType`: `Image`, `Pdf`, `Video`, `All`, `Both` (= Bild + PDF, legacy) |
| `Signature` | 1 pro Item | Item | **nie** | „Never derived from collected data.“ `signingPersonType`: `User` (Berater), `Customer`, `Other`. `locksSegment: true` sperrt das Segment nach dem Unterschreiben. |
| `Title` | – | – | – | Überschrift. Gruppiert Items inhaltlich, nützlich als Prompt-Kontext. |
| `Description` | – | – | – | Hinweistext für den Berater |
| `PlannedLayout`, `Datasheets`, `ComponentList`, `CircuitPlan` | – | – | – | Kommen nur in `h360Installation` vor. Anzeige von Planungsdaten. Für uns ignorieren. |

### 1.3 Bedingungen (`ConditionalAction`)

```ts
{ action: "show" | "hide",
  condition: { type: "partFilled", filled: boolean, itemId, partId } }
```

- `show`: versteckt, außer die Bedingung gilt. `hide`: versteckt, solange die Bedingung gilt.
- Die Bedingung prüft genau **einen Part** eines **Radio- oder Checkbox-Items**: Ist der Part angehakt (`filled: true`) bzw. nicht angehakt (`filled: false`)? Bei Image-Parts zählt „hat einen Upload“.
- Referenzen zeigen nur **rückwärts**:
  - Block → Item in einem früheren Block
  - Segment → Item in einem früheren Segment desselben Blocks
  - Item → früheres Item im selben Segment
- Versteckt vererbt sich nach unten. Versteckte Elemente werden nicht ausgefüllt, und ihre Parts zählen als „nicht gefüllt“ (das kann Folgebedingungen auslösen).
- **Konsequenz für die Pipeline:** Sichtbarkeit in Dokumentreihenfolge in einem Durchlauf auswerten. Weil Referenzen nur rückwärts zeigen, gibt es keine Zyklen. Nach jeder Änderung durch den Nutzer neu auswerten, weil sich die Sichtbarkeit nachgelagerter Felder ändern kann.
- **In der Beispiel-Checkliste gibt es keine einzige `conditionalAction`.** Für „Any checklist“ (Stretch-Goal) trotzdem implementieren. Die Beispiel-Checkliste hat dafür viele *implizite* Bedingungen, siehe Abschnitt 5.

---

## 2. Die Beispiel-Checkliste im Überblick

76 Items: 20 Radio, 16 Freetext, 16 Image (18 Slots), 12 Title, 7 Signature, 3 Checkbox, 2 Description.

| # | Block | Farbe (bg) | Segment | Items | Tasks | davon Pflicht |
|---|---|---|---|---|---|---|
| 1 | PV | `#92d050` | PV: Basic customer information | 6 | 5 | 4 |
| | | | PV: Building and scaffolding | 8 | 6 | 5 |
| | | | PV: Roof planning | 6 | 6 | 5 |
| | | | PV: Meter cabinet | 4 | 4 | 4 |
| 2 | Heat pump | `#425889` | HP: Basic planning information | 5 | 6 | 4 |
| | | | HP: Indoor technical feasibility | 9 | 8 | 7 |
| | | | HP: Outdoor technical feasibility | 5 | 5 | 4 |
| 3 | Step 1 - Grid operator registration | `#7b2465` | PV system | 20 | 19 | 0 |
| 4 | Step 1 - Grid operator registration | `#ff7a00` | Heat pump | 13 | 12 | 0 |
| | **Summe** | | | **76** | **71** | **33** |

- **33 Pflicht-Tasks, davon 7 Unterschriften** → 26 Pflicht-Tasks, die die Pipeline befüllen kann (11 Radio, 3 Freetext, 12 Image-Slots).
- **Die Blöcke 3 und 4 (Netzbetreiber-Anmeldung) haben keinen einzigen Pflicht-Task.** Ein Segment kann dort also formal „fertig“ sein, obwohl alles leer ist. Unsere Lücken-Erkennung darf sich deshalb **nicht nur auf `required` stützen**. Für die Netzanmeldung sind Zählernummer, Zählerfoto und Vollmacht faktisch unverzichtbar.
- **Zwei Blöcke heißen gleich** („Step 1 - Grid operator registration“). Sie sind nur über das Segment („PV system“ bzw. „Heat pump“) und die Farbe unterscheidbar. Intern immer über den Block-Index oder `blockName + segmentName` adressieren.
- Pflicht-Unterschriften: 6 × `User` (Berater), 1 × `Customer` ([44085697] im Segment „HP: Indoor technical feasibility“, `locksSegment: false`). Die beiden Signaturen in diesem Segment sind also **kein** Duplikat: Eine unterschreibt der Kunde, eine der Berater.

---

## 3. Feld-Katalog

Spalten: Item · Typ · Optionen (Part-Präfix) · Quelle · Extraktionsregel / Fallen · Bezug zur Transkript-Analyse.

### 3.1 Block PV

**PV: Basic customer information** (Title: „Customer's PV product wishes“)

| Item | Typ | Optionen | Quelle | Regel / Fallen | Bezug |
|---|---|---|---|---|---|
| [6c27d96c] Desired system size in kWp* | Radio | `< 5` [71481414] · `5-7` [868861be] · `7-10` [20008972] · `10-15` [9004bed8] · `As much as possible` [7c0e8c64] | G | **Kundenwunsch**, nicht der Planungsvorschlag des Beraters. „Use all of it“ → As much as possible. Spätere Aussage gewinnt. Kein Bucket für > 15 kWp: Ein Wunsch von 18 kWp ist „As much as possible“ oder `needs_human`. | K3, K7 |
| [b5e75f13] Smart energy management?* | Radio | Yes [5658cef7] · No [9cb92d4d] | G | Explizite Zustimmung des Kunden. Kein dynamischer Tarif ≠ kein Energiemanagement. | |
| [9e6950c6] When should the project be carried out?* | Radio | ASAP [01f71abe] · 2-3 months [eae19f44] · 4-6 months [74500378] · 6-12 months [703659f7] | G | Letzte verbindliche Kundenaussage gewinnt. Relative Angaben („Anfang nächsten Jahres“) relativ zum Besuchsdatum in Monate umrechnen. Terminvorschläge des Beraters sind kein Wert. Keine Option für > 12 Monate. | K3 |
| [b9ff8b42] Competing offer received?* | Radio | Yes [c780a948] · No [8955ab23] | G | Nur ein Angebot **für dieses Haus und diesen Kunden**. Angebote von Bruder, Nachbar oder Freund zählen nicht. „Will noch Angebote einholen“ ≠ Yes. | K5 |
| [3a610b58] Other customer wishes | Freetext | – | G | Sammelfeld: Notstrom, Wallbox ja/nein, Finanzierung, Wunsch nach Angebot per Mail, Bedenken. Nur Wünsche des Kunden, keine Verkaufsargumente. Stichpunkte statt Prosa. | K7, K10 |

**PV: Building and scaffolding** (Titles: „Building“, „Scaffolding“)

| Item | Typ | Optionen | Quelle | Regel / Fallen | Bezug |
|---|---|---|---|---|---|
| [e38f2040] Is the building listed?* | Radio | Yes [b6059c47] · No [5f14b66f] | G (+ Web-Recherche) | Wird oft nicht besprochen → `missing` mit Rückfrage, **nicht** „No“ raten. Optional: Denkmalliste per Tavily prüfen. | K8/Lücken |
| [f2e029d6] Ownership* | Radio | Owner and primary residence [bb8e651a] · Owner only [a7c2f8ea] · Not the owner [a97dc845] | G | Darf aus Indizien abgeleitet werden („when we bought the place“), dann aber mit mittlerer Konfidenz. Vermietete Zweitimmobilien sind ein anderes Objekt. | K5 |
| [bd6aa2b7] Can scaffolding be put up?* | Radio | Yes [72cf61ad] · No [bcb32ab1] | G+F | Foto: freie Fläche vor der Fassade, Hecken, Wintergarten, Hanglage. Gespräch: „da kommt ein Gerüst hin“. | |
| [b3d365c5] Scaffolding area | Image | 1 Slot*, siehe 4 | F | | K9 |
| [c492d8da] More information about the building | Freetext | – | G+F | Baujahr, Bauart (freistehend, Reihenhaus), frühere Nutzung (Mehrparteienhaus), Zugänglichkeit. Auch die Infos, die bei der Objektart [95a7efc3] keinen Platz finden. | K6 |
| [e0d8bd3b] Consultant's signature* | Signature (User, sperrt) | – | – | Leer lassen | |

**PV: Roof planning** (Title: „Roof planning“)

| Item | Typ | Optionen | Quelle | Regel / Fallen | Bezug |
|---|---|---|---|---|---|
| [1aa2942f] Photos of the roof surfaces | Image | 2 Slots*, siehe 4 | F | Drohnenfotos gehören hierher. Nicht das Nachbardach zuordnen. | K5 |
| [faf31360] Roof pitch | Freetext | – | G (+ D) | Zahl + Einheit (°). Messung, Drohne oder Rechnung schlägt Schätzung. Bei mehreren Dachflächen alle nennen. | K1, K8 |
| [d9a11fbf] Tile type* | Radio | Beaver tail [1b6d6905] · Flat tile [ea5661bf] · Pantile [002aefcd] · Frankfurt pan tile [60547455] · Other [ffd2bb0f] | **G+F** | **Bestes Demo-Feld für Foto gegen Gespräch.** Foto des Ziegels schlägt die Aussage des Kunden. `Other` bei Faserzement, Schiefer, Blech, Bitumen → dann **Asbest-Check** (Wellplatten vor 1993). Gemischte Eindeckung → Hauptfläche + Hinweis oder `needs_human`. | K2, K6 |
| [8386b490] Photo of a roof tile | Image | 1 Slot*, siehe 4 | F | | |
| [b14c6c6c] Consultant's signature* | Signature | – | – | | |

**PV: Meter cabinet**

| Item | Typ | Optionen | Quelle | Regel / Fallen | Bezug |
|---|---|---|---|---|---|
| [9b1143a1] Photos of the meter cabinet | Image | 1 Slot*, siehe 4 | F | | |
| [9e18fc3f] Meter cabinet replacement* | Radio | Yes [b174a574] · No [bdde3552] · Not sure [d9a266f2] | **G+F** | Foto-Indizien für **Yes**: Holzbrett/Holzplatte, Schraubsicherungen (Diazed/Neozed in Porzellan), kein freier Zählerplatz, kein APZ-Feld, kein Überspannungsschutz, Stoffkabel. Wenn Indizien unklar sind → `Not sure` + Flag, nicht `No`. „Not sure“ ist eine echte Option, kein Fehlerstatus. | F1, F17 |
| [adf45a2f] Meter cabinet number* (Freetext) | Freetext | – | ? | **Semantik unklar:** Nummer des Zählerschranks oder Zählernummer? In keinem Transkript genannt. Bis zur Klärung `needs_human`, optional mit der Zählernummer als Vorschlag. **Reonic fragen.** | K6 |
| [68c09b71] Consultant's signature* | Signature | – | – | | |

### 3.2 Block Heat pump

**HP: Basic planning information**

| Item | Typ | Optionen | Quelle | Regel / Fallen | Bezug |
|---|---|---|---|---|---|
| [b4da743f] How is hot water supplied? | Checkbox | Hot water storage tank [9bf40ee2] · Instantaneous water heater [827fc899] | **G+F** | **Mehrfachauswahl.** Zentrale Lösung + dezentrale Geräte (Durchlauferhitzer im Dachgeschoss, Untertischgerät) → beide Haken. Foto des Heizraums zeigt den Speicher oder die Kombitherme. Ohne Speicher → Flag „neuer Speicher nötig“. | K4, Tipp „Hot water“ |
| [1de0a7b5] Is there a solar thermal system?* | Radio | Yes [1e25cf27] · No [7c454444] | G+F | Nur **vorhandene** Anlage. Wunsch nach Solarthermie ≠ Yes. Foto: Kollektoren auf dem Dach (nicht mit PV-Modulen verwechseln: Solarthermie hat Rohre, PV hat Zellraster). | K5 |
| [4a8e978c] Photos of the solar thermal system | Image | 1 Slot*, siehe 4 | F | **Implizit bedingt:** Bei [1de0a7b5] = No → `not_applicable`. | §5 |
| [aeea755f] More information about the hot water* | Freetext | – | G | Speichergröße, Alter, Zirkulation, Bedarf (Badewanne), Rückbau oder Einbindung der Solarthermie. **Pflicht**, also nie leer lassen: Wenn nichts bekannt ist → `missing` mit Rückfrage. | |
| [b410e00a] Signature* | Signature (User) | – | – | | |

**HP: Indoor technical feasibility** (Titles: „Current heating system“, „New heat pump“)

| Item | Typ | Optionen | Quelle | Regel / Fallen | Bezug |
|---|---|---|---|---|---|
| [1c1070c9] Photos of the current heating system | Image | 2 Slots* (Anlage, Typenschild), siehe 4 | F | Typenschild per OCR auslesen (Hersteller, Baujahr, Leistung kW) und in [f2efc498] übernehmen | |
| [4de79312] Narrowest and lowest passage to the indoor-unit room* | Freetext | – | G (+ F) | **Maße** in cm: Breite × Höhe der engsten Tür, Treppe, Kurve. Messung schlägt Schätzung. Raumhöhe des Heizraums gehört auch dazu (Speicherhöhe!). Mit Gerätemaßen vergleichen → Flag. | K1, F2, F11 |
| [7715652d] Location of the new heat pump's indoor unit | Image | 1 Slot*, siehe 4 | F | | |
| [409f7ad8] Wall penetration, inside | Image | 1 Slot*, siehe 4 | F | | |
| [f2efc498] Anything else noticeable | Freetext | – | G+F | Heizraum: Feuchtigkeit, Grundwasser, Schornstein, Typenschild-Daten, Heizkörper oder Fußbodenheizung, Heizlast | F4, F18 |
| [44085697] Signature* | Signature (**Customer**) | – | – | Unterschrift des Kunden | |
| [11344ad3] Signature* | Signature (User, sperrt) | – | – | | |

**HP: Outdoor technical feasibility**

| Item | Typ | Optionen | Quelle | Regel / Fallen | Bezug |
|---|---|---|---|---|---|
| [aaa8f15f] Heat pump location outdoors | Image | 1 Slot*, siehe 4 | F | | |
| [5dd345d5] Wall penetration, outside | Image | 1 Slot*, siehe 4 | F | | |
| [a2aa5384] Distance to neighbouring buildings* | Radio | Detached > 50 m [379a3c84] · 20-50 m [2e520f79] · 10-20 m [0fd29168] · 5-10 m [47566c1b] · < 5 m [4039a434] | **G+F** | **Gemessener Wert schlägt Schätzung.** Gemessen wird bis zum nächsten **Fenster bzw. Gebäude des Nachbarn**, nicht zur Grundstücksgrenze. < 5 m → Lärm-Flag (TA Lärm). Werte genau auf einer Bucket-Grenze (5, 10, 20, 50 m): unteren Bucket nehmen + Hinweis. | K1, F15 |
| [ba7ef50f] More information about the outdoor area | Freetext | – | G+F | Untergrund, Sockel, Kondensat, R290-Abstand zu Schächten, Fenstern und Kellerabgängen, Leitungslänge, Anlieferweg, Tiere | F10–F12, F16 |
| [a49dbd1c] Consultant's signature* | Signature | – | – | | |

### 3.3 Block „Step 1 - Grid operator registration“ – PV system

Alle Felder sind optional, aber für die Netzanmeldung relevant. Titles: „General customer data“, „Meter information“, „Planning documentation“. Description [2ad2c496]: „Please take good photos …“

| Item | Typ | Optionen | Quelle | Regel / Fallen | Bezug |
|---|---|---|---|---|---|
| [04111cdb] Customer's date of birth | Freetext | – | G / D | Geburtsdatum der Person, **auf die der Stromvertrag läuft** (kann die Ehepartnerin sein). Format `YYYY-MM-DD`. Personenbezogene Daten → nur im Feld, nicht in Logs. | K7 |
| [5b22bc4f] Reduced grid fees (§ 14a EnWG) | Radio | Module 1 [38985898] · Module 2 [303e6ca1] | G | Modul 1 = pauschale Reduktion, Modul 2 = prozentuale Reduktion mit separatem Zähler. Nur setzen, wenn es explizit besprochen wird. | K2 |
| [f44ea8c2] Connection to the control box | Radio | EEBUS (digital) [a2bdbdd8] · Relay contact [f5fbe32f] | G | Wird selten besprochen → `missing`. Nicht raten. | |
| [0c08e347] Existing PV system (incl. balcony solar) | Radio | Yes [3ce3e0ff] · No [92e943e4] | **G+F** | **Balkonkraftwerke zählen ausdrücklich.** Erstes „Nein“ ist nicht endgültig. Indizien: Zählerstand 2.8.0 > 0, Module auf dem Dach oder am Balkon, Wechselrichter im Keller. PV in der Firma des Kunden ≠ Yes. | K4, K5, F8 |
| [f730f804] Details of the existing system (kWp, inverter, year) | Freetext | – | G+F | **Implizit bedingt** auf [0c08e347] = Yes. Fehlende Teile (z. B. Hersteller) als Lücke nennen. | §5 |
| [02312763] Meter number | Freetext | – | **F (OCR)** + G | Zählernummer (z. B. `1ESY1161204937`). Foto-OCR schlägt buchstabierte Aussage. Normalisieren: Großbuchstaben, keine Leerzeichen. Format-Check: DIN 43863-5, typischerweise 14 Zeichen. | K8 |
| [28e68255] Meter location | Freetext | – | G+F | Keller, Flur, Hausanschlussraum, Außenschrank | |
| [4e92c68d] If meters are merged: both meter numbers | Freetext | – | F+G | **Implizit bedingt** auf [bbb6898c] = Yes. Beide Nummern, jeweils mit Ort. | §5 |
| [95a7efc3] Property type | Radio | Single-family [a26318e2] · Multi-family [7f4c2afe] · Semi-detached [5472fc6a] · Apartment [4bd52b21] · Barn [915c1008] · Garage [a66bbb7f] · Carport [765694f3] | G+F | **Keine Option für Reihenhaus.** Reihenmittelhaus, „offiziell Einfamilienhaus, faktisch drei Haushalte“ → nächste Option + Hinweis oder `needs_human`. | K6 |
| [bbb6898c] Meters need merging? | Radio | Yes [b80281f3] · No [7a6cd366] | G+F | Mehr als ein aktiver Zähler für denselben Haushalt → Yes. Foto des Zählerschranks zeigt mehrere Zähler. | K2, F3 |
| [c72e7218] Meter change needed? | Radio | Yes [79565e30] · No [97a6ed5b] | G+F | Ferraris-Zähler (Drehscheibe) oder digitaler Zähler ohne Zweirichtungsfunktion → Yes. Smart Meter mit 2.8.0 → meist No. | K2 |
| [2541a74d] Photo of meter 1.8.0 | Image | 1 Slot, siehe 4 | F | | |
| [05b94107] Photo of meter 2.8.0 | Image | 1 Slot, siehe 4 | F | **Implizit bedingt:** Nur wenn es eine Einspeisung gibt (Bestands-PV). Sonst `not_applicable`. | §5 |
| [2dd18f63] Photo of the service connection box | Image | 1 Slot, siehe 4 | F | | Tipp „House connection box“ |
| [c53e0089] Photo/file of the power of attorney | Image | 1 Slot (Bild oder PDF), siehe 4 | D | Wird praktisch immer nachgereicht → `missing` + Nachforderung (Vonage). | K9 |
| [148134d0] Photo quality check | Checkbox | No distracting reflections [9fa05e6f] · Correct brightness [35835be6] · No fingers, shadows or objects [3e7dea0b] · Different angles [5285d876] | F (Bildanalyse) | **Positive Aussagen:** Ein Haken bedeutet „Kriterium erfüllt“. Auf **alle Fotos dieses Segments** anwenden. Nur haken, wenn jedes Foto das Kriterium erfüllt. Sonst offen lassen + Hinweis, welches Foto durchfällt. Stretch-Goal „Photo quality check“. | K9 |

### 3.4 Block „Step 1 - Grid operator registration“ – Heat pump

Im Kern eine Teilmenge der PV-Variante. Neu ist nur [3f99f655].

| Item | Typ | Entspricht PV-Feld | Hinweis |
|---|---|---|---|
| [6e3005da] Customer's date of birth | Freetext | [04111cdb] | identischer Wert |
| [493519fa] § 14a EnWG | Radio: Module 1 [9e12a18f] · Module 2 [2b0ef577] | [5b22bc4f] | i. d. R. identisch. §14a betrifft vor allem die WP (steuerbare Verbrauchseinrichtung). |
| [562091a5] Connection to the control box | Radio: EEBUS [73415cdb] · Relay [7443579d] | [f44ea8c2] | identisch |
| [8d990f28] Meter number | Freetext | [02312763] | identisch, außer es gibt einen separaten WP-Zähler |
| [56a5c6e3] Meter location | Freetext | [28e68255] | identisch |
| [3f99f655] Apply for a meter? | Radio: Yes [842e1eb2] · No [5770760e] | – | Separater WP-Zähler (Wärmepumpentarif / §14a Modul 2) → Yes. Modul 1 ohne eigenen Zähler → No. Konsistenz mit [493519fa] prüfen. |
| [8725cdfd] Photo of meter 1.8.0 | Image | [2541a74d] | dieselben Fotos |
| [ddae4772] Power of attorney | Image | [c53e0089] | dasselbe Dokument |
| [025b3032] Photo quality check | Checkbox: [8e265141] · [8ed0718b] · [8e5ad284] · [8f369a04] | [148134d0] | für die Fotos dieses Segments |

---

## 4. Image-Slot-Katalog (18 Slots)

Das ist die Zielliste für die Foto-Klassifikation. Jedes Foto wird **null bis mehreren Slots** zugeordnet (z. B. ein Zählerschrank-Foto mit lesbarem Zähler → [9b1143a1/fc1b7bf0] **und** [2541a74d/99f5a523] **und** [8725cdfd/c2cc9f8f]). Alle Slots haben `maxAttachments: 10`.

| # | Slot (Item/Part) | Titel | Pflicht | Typ | Was das Foto zeigen muss | Liefert Fakten für | Typische Probleme |
|---|---|---|---|---|---|---|---|
| 1 | [b3d365c5/806a352f] | Scaffolding area on every side of the house that needs it | * | Image | Fassade + Boden davor, jede Seite mit Gerüst | [bd6aa2b7] | Nur eine Seite fotografiert |
| 2 | [1aa2942f/842e9534] | Roof surfaces to cover | * | Image | Dachflächen, die belegt werden sollen (auch Drohne) | Hindernisse, Ausrichtung, [faf31360] grob | Nachbardach, Verschattung nicht sichtbar |
| 3 | [1aa2942f/c917b002] | Roof surfaces not to cover | * | Image | übrige Dachflächen | Gauben, Fenster, Schornstein | Wird oft vergessen |
| 4 | [8386b490/a21f5534] | Roof tile | * | Image | Nahaufnahme, Ziegelform erkennbar | **[d9a11fbf]**, Asbest-Flag | Zu weit weg, Moos |
| 5 | [9b1143a1/fc1b7bf0] | Open meter cabinet | * | Image | Geöffneter Schrank, ganze Fläche | **[9e18fc3f]**, [bbb6898c], [c72e7218] | Spiegelung der Abdeckung, Tür nur halb offen |
| 6 | [4a8e978c/755742a1] | Solar thermal system, outside view | * | Image | Kollektoren von außen | [1de0a7b5] | Gilt nur, wenn Solarthermie vorhanden ist |
| 7 | [1c1070c9/a154952f] | Current heating system | * | Image | Kessel/Therme + Speicher im Raum | [b4da743f], [f2efc498] | Dunkler Keller |
| 8 | [1c1070c9/02baa8c8] | Nameplate of the current heating system | * | Image | Typenschild, lesbar | Hersteller, Baujahr, kW (OCR) | Unscharf, Reflexion |
| 9 | [7715652d/30ec4aa4] | Location of the heat pump indoor unit | * | Image | Geplanter Aufstellort im Haus | [4de79312] (Raum), Platz | |
| 10 | [409f7ad8/7f133743] | Wall penetration, inside | * | Image | Wandstelle innen für die Kernbohrung | [f2efc498] | Verwechslung mit Slot 12 (innen vs. außen) |
| 11 | [aaa8f15f/1d850399] | Location, showing some of the surroundings | * | Image | Aufstellort außen **mit Umgebung** (Nachbarhaus, Fenster) | **[a2aa5384]**, R290-Abstände | Nur Nahaufnahme ohne Umgebung |
| 12 | [5dd345d5/401c890e] | Wall penetration, outside | * | Image | Wandstelle außen | [ba7ef50f] | siehe Slot 10 |
| 13 | [2541a74d/99f5a523] | Meter 1.8.0 (readable meter number and reading) | | Both | Zählernummer + Stand 1.8.0 lesbar | **[02312763]**, [8d990f28] (OCR) | Blendung, Display aus |
| 14 | [05b94107/c7fb337b] | Meter 2.8.0 | | Both | Zählernummer + Stand 2.8.0 | [0c08e347] (2.8.0 > 0 → Einspeisung!) | Gilt nur bei Einspeisung |
| 15 | [2dd18f63/d9ccf6b2] | Service connection box | | Both | **Geschlossener** Hausanschlusskasten, PV-Aufkleber sichtbar | Hauptsicherung (wenn ablesbar) | Verdeckt, Aufkleber fehlt |
| 16 | [c53e0089/e5d8e8bc] | Power of attorney | | Both | Vollmacht inkl. IBAN, BIC, Bank, Kontoinhaber | – | Fehlt fast immer beim Besuch |
| 17 | [8725cdfd/c2cc9f8f] | Meter 1.8.0 (HP) | | Both | wie Slot 13 | [8d990f28] | Duplikat von 13 |
| 18 | [ddae4772/90b82921] | Power of attorney (HP) | | Both | wie Slot 16 | – | Duplikat von 16 |

**Klassen für den Foto-Klassifikator** (abgeleitet aus den Slots und den Track-Kategorien in CONTEXT.md):
`roof_overview`, `roof_tile_closeup`, `facade_scaffolding_area`, `meter_cabinet_open`, `meter_closeup`, `service_connection_box`, `heating_system`, `heating_nameplate`, `hot_water_tank`, `hp_indoor_location`, `wall_penetration_inside`, `hp_outdoor_location`, `wall_penetration_outside`, `solar_thermal`, `existing_pv`, `document`, `unusable` (unscharf, Finger, falsches Motiv). Mehrfach-Labels zulassen.

**Fotos, die keinen eigenen Slot haben, aber Flags auslösen:** Faserzement-Wellplatten (Asbest), Wallbox, Bestands-PV, Hausanschlusskasten mit Hauptsicherung, enge Treppe.

---

## 5. Implizite Bedingungen (`not_applicable`-Logik)

Die Beispiel-Checkliste hat keine `conditionalAction`. Trotzdem sind viele Felder inhaltlich bedingt. Die Pipeline muss diese Regeln selbst anwenden, sonst erzeugt sie falsche `missing`-Meldungen.

| Wenn | Dann | Status |
|---|---|---|
| [1de0a7b5] Solarthermie = No | Foto [4a8e978c] | `not_applicable` |
| [0c08e347] Bestands-PV = No | Details [f730f804], Foto 2.8.0 [05b94107] | `not_applicable` |
| [bbb6898c] Zähler zusammenlegen = No | Beide Zählernummern [4e92c68d] | `not_applicable` |
| Kunde will **kein PV** (z. B. T3: „vielleicht später“) | Block 1 und Block 3 | `not_applicable` (Kundenwünsche ggf. trotzdem im Freitext festhalten) |
| Kunde will **keine WP** | Block 2 und Block 4 | `not_applicable` |
| PV + WP gleichzeitig | Blöcke 3 und 4 aus denselben Fakten befüllen | siehe Abschnitt 6 |

Faustregel: Ein Feld ist `missing` nur dann, wenn es **sichtbar** ist (explizite Bedingungen) **und** inhaltlich zutrifft (implizite Bedingungen) **und** kein Wert gefunden wurde.

---

## 6. Doppelte und gekoppelte Felder

**Gleicher Fakt, mehrere Felder.** Einmal extrahieren, mehrfach schreiben, auf Gleichheit prüfen. Wenn der Nutzer eines davon korrigiert, das andere mitziehen.

| Fakt | Felder |
|---|---|
| Geburtsdatum | [04111cdb], [6e3005da] |
| §14a-Modul | [5b22bc4f], [493519fa] |
| Steuerbox | [f44ea8c2], [562091a5] |
| Zählernummer | [02312763], [8d990f28] (und evtl. [adf45a2f]) |
| Zählerort | [28e68255], [56a5c6e3] |
| Foto Zähler 1.8.0 | [2541a74d], [8725cdfd] |
| Vollmacht | [c53e0089], [ddae4772] |
| Foto-Qualität | [148134d0], [025b3032] (je eigene Fotomenge) |

**Konsistenz-Regeln** (verschiedene Felder, die zusammenpassen müssen → sonst `conflict`):
- [0c08e347] Bestands-PV = No, aber Zählerfoto zeigt 2.8.0 > 0 → Konflikt (T2).
- [bbb6898c] Zusammenlegen = Yes → [4e92c68d] braucht zwei Nummern.
- [493519fa] = Module 2 → [3f99f655] Zähler beantragen ist vermutlich Yes.
- [b4da743f] ohne „Hot water storage tank“, aber das Heizungsfoto zeigt einen Speicher → Konflikt.
- [d9a11fbf] = Other + Foto zeigt Wellplatten → Asbest-Flag.
- [9e18fc3f] Zählerschrank = No, aber Foto zeigt Schraubsicherungen oder Holzbrett → Konflikt + Flag.
- [a2aa5384] < 5 m → immer Lärm-Flag.

---

## 7. Quellen-Matrix

| Quelle | Felder |
|---|---|
| **Nur Gespräch** | [6c27d96c] kWp-Wunsch, [b5e75f13] Energiemanagement, [9e6950c6] Zeitplan, [b9ff8b42] Konkurrenzangebot, [3a610b58] Wünsche, [e38f2040] Denkmalschutz, [f2e029d6] Eigentum, [aeea755f] Warmwasser-Info, [04111cdb]/[6e3005da] Geburtsdatum, [5b22bc4f]/[493519fa] §14a, [f44ea8c2]/[562091a5] Steuerbox, [3f99f655] Zähler beantragen |
| **Nur Foto** | alle 18 Image-Slots, [148134d0]/[025b3032] Foto-Qualität |
| **Foto + Gespräch (Konfliktkandidaten)** | [d9a11fbf] Ziegel, [9e18fc3f] Zählerschrank, [bd6aa2b7] Gerüst, [b4da743f] Warmwasser, [1de0a7b5] Solarthermie, [a2aa5384] Abstand Nachbar, [0c08e347] Bestands-PV, [02312763] Zählernummer, [95a7efc3] Objektart, [bbb6898c] Zähler zusammenlegen, [c72e7218] Zählerwechsel |
| **Gespräch mit Messwert** | [faf31360] Dachneigung, [4de79312] Durchgangsmaße |
| **Freitext-Sammler** (aus allem, was übrig bleibt) | [3a610b58], [c492d8da], [aeea755f], [f2efc498], [ba7ef50f], [f730f804] |
| **Dokument** | [c53e0089]/[ddae4772] Vollmacht, ggf. Rechnungen (Dachneigung), Typenschild |
| **Nie** | 7 Signaturen, Title, Description |

---

## 8. Flags ohne eigenes Feld

Diese Punkte haben kein Checklisten-Feld, gehören aber in `flags` (und als Text in den passenden Freitext):

| Flag | Level | Auslöser | Ablage im Freitext |
|---|---|---|---|
| **Mögliches Asbestdach** | high | Foto: Faserzement-Wellplatten, Baujahr vor 1993 | [c492d8da] |
| Zählerschrank muss ersetzt werden | high | [9e18fc3f] = Yes oder Foto-Indizien | – (eigenes Feld) |
| Kein Warmwasserspeicher → neuer Speicher nötig | medium | [b4da743f] ohne Speicher | [aeea755f] |
| Abstand zum Nachbarn < 5 m → Lärm | high | [a2aa5384] = < 5 m | [ba7ef50f] |
| R290-Sicherheitsabstand zu Schächten oder Fenstern | high | Gespräch, Foto vom Außenstandort | [ba7ef50f] |
| Durchgang oder Raumhöhe zu klein für WP oder Speicher | high | [4de79312] vs. Gerätemaße | [f2efc498] |
| Hauptsicherung zu klein für WP + Wallbox | medium | Foto Hausanschlusskasten | [c492d8da] |
| Dachhindernisse / Verschattung | low | Dachfotos | [c492d8da] |
| Bestandsanlagen (PV, Solarthermie, Wallbox) | medium | Foto oder Gespräch | [f730f804] / [aeea755f] |
| Fehlende Pflichtfotos | medium | leerer Pflicht-Slot | – |

Die vollständige Flag-Liste für die drei Transkripte steht in der Transkript-Analyse, Abschnitt 2 (F1–F21).

---

## 9. Offene Fragen und Besonderheiten (beim Reonic-Team klären)

1. **[adf45a2f] „Meter cabinet number“** (Pflicht): Was ist gemeint? Eine Nummer am Zählerschrank, die Zählernummer oder die Zählpunktbezeichnung?
2. **„Not applicable“:** Das Schema erwähnt es bei jedem Pflichtfeld, aber es gibt kein Feld dafür im JSON. Wie wird es in Reonic gespeichert, und dürfen wir es setzen?
3. **Grid-Operator-Blöcke ohne Pflichtfelder:** Ist das so gewollt? Sollen wir trotzdem Lücken melden? (Unsere Annahme: ja.)
4. **Image-Slot-Beschreibungen** sind teils leer oder doppeln nur den Titel. Kriterien für ein „gutes“ Foto kommen also aus Domänenwissen, nicht aus der Checkliste.
5. **Radio-Buckets ohne Randoption:** > 15 kWp, > 12 Monate, Reihenhaus. Wie wird das in der Praxis gelöst?
6. **Typenschild-Daten** haben kein eigenes Feld. Unser Vorschlag: in [f2efc498].
7. **Antwortformat:** Erwartet Reonic für Radio und Checkbox `partId`s? (Wir nehmen das an, siehe Abschnitt 10.)

---

## 10. Output-Format (Vorschlag, auf das Schema abgebildet)

Der Vorschlag in CONTEXT.md nutzt sprechende Schlüssel (`roof_tile_type`). Mit dem echten Schema sind die Schlüssel die **Item-IDs**, die Werte die **Part-IDs**. Lesbare Texte gehen nur zusätzlich mit.

```json
{
  "checklistType": "h360Offer",
  "items": {
    "d9a11fbf-48f0-41ce-a06a-4ff3ad12a64b": {
      "type": "Radio",
      "value": { "partId": "60547455-9b00-432e-81f4-38548958e783", "label": "Frankfurt pan tile" },
      "status": "conflict",
      "confidence": 0.85,
      "evidence": [
        { "type": "photo", "file": "IMG_0412.jpg", "slot": "8386b490/a21f5534" },
        { "type": "transcript", "segment": 211, "speaker": "Speaker 2", "quote": "They're beaver tails, I think." },
        { "type": "transcript", "segment": 212, "speaker": "Speaker 1", "quote": "those aren't beaver tails … Frankfurt pan tiles" }
      ],
      "note": "Customer said beaver tail, consultant and photo say Frankfurt pan tile."
    },
    "b4da743f-5a00-4b3f-b8d5-2a2760ad8a3a": {
      "type": "Checkbox",
      "value": [
        { "partId": "9bf40ee2-5231-49c2-af35-8b44eccbd5eb", "label": "Hot water storage tank" },
        { "partId": "827fc899-04bc-45eb-856c-1256b88c168c", "label": "Instantaneous water heater" }
      ],
      "status": "filled"
    },
    "1aa2942f-cf3c-4dbc-bd41-354d75390a11": {
      "type": "Image",
      "value": {
        "842e9534-…": ["IMG_0401.jpg", "IMG_0402.jpg"],
        "c917b002-…": []
      },
      "partStatus": { "842e9534-…": "filled", "c917b002-…": "missing" },
      "note": "No photo of the roof surfaces not to be covered."
    },
    "e0d8bd3b-0d3e-4a17-b804-9d4e11145ecd": { "type": "Signature", "status": "needs_human" }
  },
  "flags": [
    { "level": "high", "text": "Old meter cabinet with screw fuses: replacement likely needed.", "items": ["9e18fc3f-…"], "evidence": [] }
  ],
  "completion": { "requiredTasks": 33, "done": 21, "bySegment": {} }
}
```

- Image-Items haben einen **Status pro Slot** (`partStatus`), weil jeder Slot ein eigener Task ist. Dasselbe gilt für Checkbox-Parts.
- `completion` lässt sich direkt aus Abschnitt 2 berechnen. Das ist eine gute Kennzahl für die Demo („31 von 33 Pflicht-Tasks automatisch erledigt“).

---

## 11. Verallgemeinerung auf beliebige Checklisten (Stretch-Goal)

Die Pipeline sollte nichts über die Beispiel-Checkliste hart kodieren. Stattdessen:

1. **Checkliste laden und flach machen:** pro fillable Item ein Eintrag mit Pfad (Block › Segment › nächster Title), Typ, Titel, Beschreibung, Optionen, `required`, Bedingung.
2. **Prompt pro Segment** statt pro Checkliste: Titel + Description + alle Optionen + relevante Fakten. Segment-Titel und Title-Items geben dem Modell den Kontext („Meter information“).
3. **Foto-Slots dynamisch** aus `ImagePart.title` + `description` + Item-Titel beschreiben und Fotos per Ähnlichkeit zuordnen (Klassifikator-Labels aus Abschnitt 4 als Prior, nicht als feste Liste).
4. **Bedingungen** generisch auswerten (Abschnitt 1.3). Implizite Bedingungen nur als Heuristik („Details zu X“ hängt an „Gibt es X?“).
5. **Duplikate** über gleiche Titel innerhalb einer Checkliste erkennen (siehe Abschnitt 6) und gemeinsam befüllen.
6. **Unbekannte Item-Typen** (`PlannedLayout`, `Datasheets`, `ComponentList`, `CircuitPlan`) ignorieren und Signaturen nie befüllen.
7. **Test:** Eine zweite Checkliste selbst bauen (z. B. nur WP, mit `conditionalAction` auf „Solarthermie = Yes“) und prüfen, dass die Pipeline ohne Codeänderung läuft.
