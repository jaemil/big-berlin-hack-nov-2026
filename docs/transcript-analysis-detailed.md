# Transkript-Analyse: Detailfassung (für Agents)

Menschenlesbare Kurzfassung: [transcript-analysis.md](./transcript-analysis.md).

Diese Datei ist als Arbeitsgrundlage für Agents gedacht: Prompt-Design, Testfälle (Golden Outputs), Evaluierung und Konflikt-Regeln. Sie beschreibt, welche Probleme in den Demo-Transkripten stecken und welcher Wert pro Checklisten-Feld korrekt wäre.

## 0. Konventionen

- **Quellen:** `data/reonic/transcript-{1,2,3}.json` (Format `{meetingName, segments: [{timeSeconds, speaker, text}]}`), `data/reonic/checklist.example.en.json` (Typ `h360Offer`), `data/reonic/checklist.types.ts`, Track-Kontext `data/track-media/ad07e4f51869.md`.
- **Segment-Referenz:** `T1#208` = `transcript-1.json` → `segments[208]` (0-basierter Array-Index, nicht `timeSeconds`).
- **Item-Referenz:** `[e38f2040]` = die ersten 8 Zeichen der Item-`id` in `checklist.example.en.json`. Diese Präfixe sind eindeutig (76 Items, 76 Präfixe).
- **Sprecher:** In allen drei Transkripten ist `Speaker 1` der Berater. Rollen stehen nicht in den Daten und müssen abgeleitet werden.
  - T1: `Speaker 2` = Herr Becker (Kunde). `Speaker 3` = Ehefrau, kommt erst ab `T1#242` dazu.
  - T2: `Speaker 2` = Rolf Fischer. `Speaker 3` = Frau Fischer. `Speaker 4` = **Kunde aus einem Referenzvideo (anderes Haus!)** `T2#41–43`.
  - T3: `Speaker 2` = Herr Hoffmann. Die Ehefrau ist anwesend, spricht aber nicht.
- **Statuswerte**, wie sie hier verwendet werden: `filled`, `conflict`, `needs_human`, `missing`, `not_applicable`.
  - `needs_human`: Die Information ist vorhanden, passt aber auf keine Option, oder die Entscheidung liegt bewusst bei einem Menschen.
  - `not_applicable`: Das Feld ist für dieses Projekt irrelevant (z. B. PV-Block in T3, Foto 2.8.0 ohne Einspeisung).
- **Einschränkungen der Demo-Daten:**
  - Fotos und Transkripte sind nicht verknüpft.
  - Die Bilddateien in `data/hackathon-images/` heißen `Gemini_Generated_Image_<hash>.jpeg`. Anders als `CONTEXT.md` behauptet, verraten die Dateinamen den Inhalt nicht.
  - Alle Aussagen zu Fotos in dieser Datei beziehen sich auf das, was das Transkript über Fotos *sagt* (Soll-Fotos), nicht auf echte Bilder.

---

## 1. Konflikt-Taxonomie

Jede Kategorie hat eine ID, auf die sich die Tabellen in Abschnitt 3 beziehen.

### K1 – Schätzung wird durch Messung oder Dokument überschrieben
Regel: Messung > Dokument > Berater-Schätzung > Kunden-Schätzung. Bei gleicher Qualität gewinnt die spätere Aussage. Die frühere Aussage bleibt als Evidenz mit Hinweis „korrigiert“ erhalten.

| Ref | Früher | Später | Auswirkung |
|---|---|---|---|
| T1#208–210 | Berater: Dachneigung „about twenty-five“ | Drohne: 28° | Dachneigung = 28° |
| T1#68–71 | Kunde: Raumhöhe „not that high, not that low“ | gemessen 2,54 m | Gebäudeinfo |
| T2#167–169 | Tür „eighty“ | 76 cm lichte Breite | Engster Durchgang |
| T2#199–202 | Kunde: Nachbar „ten, twelve metres“ | gemessen 7,40 m | Radio **5–10 m** statt 10–20 m |
| T3#66–68 | Kunde: Tür „about eighty, at least“ | gemessen 71 × 198 cm | Engster Durchgang |
| T3#167–169 | Kunde: Nachbar „six metres at least“ | gemessen 3,60 m | Radio **< 5 m** statt 5–10 m + Lärm-Flag |
| T3#187 → T3#285 | „The roofer said forty degrees“ | Dachdeckerrechnung: 35° | Dachneigung = 35°. Achtung: Die Korrektur steht im vorletzten Teil des Gesprächs. |
| T3#182–183 | Berater: „Four collectors?“ | Kunde: „Three.“ | 3 Flachkollektoren |

**Selbstkorrektur innerhalb eines Satzes** (dieselbe Regel, letzte Nennung gewinnt):
- T3#199: „Thirty-five hundred. No, thirty, two thousand five hundred kilowatt hours.“ → 2.500 kWh
- T3#24: „My heat pump was put in at the end of two thousand, sorry, my oil heating was put in at the end of 2005.“ → Ölheizung, 2005. Es gibt **keine** Wärmepumpe.
- T3#240–243: Preis „about forty-five … Forty-three.“ → 43.000 €

### K2 – Der Kunde irrt, der Berater (Experte) korrigiert
Regel: Bei technischen Fakten gewinnt der Berater bzw. das Foto über den Kunden. Wenn ein Foto vorhanden ist, entscheidet es. Sonst `filled` mit Hinweis auf die widersprüchliche Aussage.

| Ref | Kunde | Korrektur | Feld |
|---|---|---|---|
| T1#211–212 | „They're beaver tails, I think.“ | „those aren't beaver tails … Frankfurt pan tiles“ | Ziegel [d9a11fbf] = Frankfurt pan tile. **Ideal für eine Demo von Foto gegen Gespräch.** |
| T1#146–150 | „Just the one“ (aktiver Zähler) | Berater sieht einen zweiten laufenden Zähler (Dachboden, ehemalige Wohnung) | Zähler zusammenlegen [bbb6898c] = Yes |
| T2#127–128 | „There's a digital one in there already.“ | „Digital, but not smart. It gets changed.“ | Zählerwechsel [c72e7218] = Yes |
| T2#129–135 | „for the heat pump we need a separate meter anyway, right?“ | „No, you don't need that.“ → Modul 1 | Zähler beantragen [3f99f655] = No, §14a = Module 1 |
| T2#156–158 | 300 l Warmwasser reiche nicht (Badewanne mit 330 l) | Berater: „Three hundred is plenty.“ | Kein Feldwert, aber als Kundenbedenken im Freitext festhalten |

### K3 – Spätere Aussage gilt mehr als frühere (Absichten und Wünsche)
Regel: Bei Wünschen, Zeitplänen und Entscheidungen gewinnt die **letzte verbindliche Kundenaussage**. Frühere Aussagen werden als Evidenz behalten.

| Ref | Früh | Spät | Feld |
|---|---|---|---|
| T1#12 → T1#294–295 | „Honestly, as soon as possible.“ | „Realistically, beginning of next year. So four, five, six months from now. Not before.“ | Zeitplan [9e6950c6] = **In 4-6 months** |
| T2#312 → T2#315–318 | „As soon as possible.“ | „Two, three months from now.“ + „All in one go.“ | Zeitplan = **In 2-3 months** |
| T2#56 → T2#267–270 | Berater draußen: „Ten kilowatt peak“ | 18 kWp, 40 × 455 W. Kundin: „Use all of it.“ | PV-Größe [6c27d96c] = As much as possible |
| T3#11, T3#276 | Berater schlägt Installation Mitte/Ende August vor | Kunde will mit den Kindern sprechen, Folgetermin am Montag (T3#271–275) | Zeitplan = leer, `needs_human`. **Nicht** mit dem Vorschlag des Beraters befüllen. |

### K4 – Versteckte oder vergessene Fakten
Regel: Eine verneinende Aussage („nothing“) wird durch eine spätere konkrete Aussage oder eine Messung überschrieben. Die verneinende Aussage nie als endgültig behandeln, bevor das ganze Gespräch durchgesehen ist.

- **T2#81–90 (Bestehende PV):** Frau Fischer: „No, nothing.“ Rolf Fischer: „Jonas has that plug-in thing on his balcony.“ Das sind 2 × 400 W mit 800-W-Mikrowechselrichter, Hersteller unbekannt, installiert 2024.
  - Bestätigt durch Zählerstand 2.8.0 = 112 kWh (T2#124–125).
  - → [0c08e347] = Yes. [f730f804] teilweise ausgefüllt (Hersteller fehlt). Foto 2.8.0 [05b94107] erforderlich.
- **T1#146–149:** zweiter aktiver Zähler (siehe K2).
- **Später erwähnter Durchlauferhitzer:**
  - T1#116: Dusche im Dachgeschoss mit „its own electric thing on the wall. Instantaneous heater.“
  - T3#142: Waschbecken im Dachgeschoss mit „its own little electric water heater under the sink“.
  - → Bei der Checkbox [b4da743f] ist jeweils **zusätzlich** zum Speicher „Instantaneous water heater“ anzukreuzen.

### K5 – Fakten zu einem anderen Objekt (Entity-Leakage)
Regel: Jeder extrahierte Fakt bekommt ein Zielobjekt. Nur Fakten über das besuchte Haus und dessen Bewohner dürfen in Felder.

| Ref | Inhalt | Warum es eine Falle ist |
|---|---|---|
| T1#227–231 | „I have two big systems at the company“ (17 und 83 kWp) | **Keine** bestehende PV am Haus. [0c08e347] = No (T1#228–229: „No, nothing here.“) |
| T1#23–25 | Kunde wollte Solarthermie, Berater rät ab | Es gibt keine Solarthermie. [1de0a7b5] = No |
| T1#268–273 | Angebot des Bruders über 25.000 € | Anderes Haus. Kein eigenes Konkurrenzangebot. |
| T1#306–311 | Vermietetes Haus, 4 Einheiten, Öl, 385 m² | Separater Lead. Nicht Teil dieser Checkliste. Darf höchstens als „weitere Kundenwünsche/Lead“ erscheinen. |
| T1#204 | „I planned it on the neighbour's roof.“ | Drohnenaufnahmen bzw. Planung könnten das Nachbardach zeigen. Foto-Zuordnung prüfen. |
| T2#41–44 | Referenzvideo (`Speaker 4`): Reihenhaus, Kessel auf dem Dachboden | Komplett anderes Haus. **Darf nichts befüllen.** |
| T2#129, T2#152 | „In my other buildings that's all separate.“ „I've got other buildings“ | Der Kunde besitzt weitere Gebäude. Hier kein Feldwert. |
| T2#290 | Pelletheizung eines Freundes, 35 % Förderung | Irrelevant |
| T3#164–165, T3#193 | Wärmepumpe des Nachbarn neben dessen Schacht, Vorgarten des Nachbarn | Nachbarhaus |
| T3#246–248 | Nachbar/Freund hat ein Angebot (Bosch) | Kein eigenes Angebot des Kunden |
| T3#52 | Berater schlägt Balkonkraftwerk vor | Vorschlag, nicht vorhanden. Bestehende PV = No |

### K6 – Die Antwortoptionen passen nicht genau (`needs_human` oder Option + Hinweis)

| Ref | Feld | Problem | Empfehlung |
|---|---|---|---|
| T1#141–147 | Objektart [95a7efc3] | Früher Dreifamilienhaus mit 3 Zählerplätzen, jetzt Einfamilienhaus, Dachgeschoss aber noch auf eigenem Zähler | Single-family house, `filled` + Hinweis |
| T2#27–36 | Objektart [95a7efc3] | „It's three, sort of“ – Mutter, Sohn, Eltern. Offiziell ein Haus, Treppenhaus offen. Die Mutter hat einen eigenen Zähler. | Single-family house („on paper“), Konfidenz mittel + Hinweis. Relevant für Förderung und Netzanmeldung. |
| T3#208, T3#232 | Objektart [95a7efc3] | Reihenmittelhaus, „one residential unit“. Es gibt keine Option „Reihenhaus“. | Single-family house + Hinweis „Reihenmittelhaus“, oder `needs_human` |
| T2#63–64 | Ziegel [d9a11fbf] (Radio) | Hauptdach Frankfurter Pfanne, Gauben Biberschwanz | Frankfurt pan tile (die zu belegenden Flächen) + Hinweis auf die Gauben |
| T1#268, T1#290 | Konkurrenzangebot [b9ff8b42] | „I'm getting more offers“, das Angebot des Bruders zählt nicht. Es gibt noch kein eigenes. | `needs_human` oder No mit niedriger Konfidenz |
| T3#246–248 | Konkurrenzangebot [b9ff8b42] | Will mit dem Nachbarn sprechen, der ein Angebot hat | `needs_human` oder No mit niedriger Konfidenz |
| T1#38–41 vs. T1#236–237 | Smart Energy Management [b5e75f13] | Will **keinen** dynamischen Tarif, aber den Energiemanager | Yes. Die Ablehnung des dynamischen Tarifs gehört in [3a610b58]. |
| T2#136 | Steuerbox [f44ea8c2]/[562091a5] | „whether that's connected digitally or by relay, our electrician decides that on site“ | `needs_human` |
| alle | „Meter cabinet number“ [adf45a2f] | Semantik unklar: Nummer des Zählerschranks oder Zählernummer? In keinem Transkript wird eine Zählerschrank-Nummer genannt. | `needs_human`, oder Zählernummer mit Hinweis. Beim Reonic-Team nachfragen. |

### K7 – Sprecher- und Rollenzuordnung
- **T1#312–317 (Geburtsdatum):** Den Stromvertrag hat die Ehefrau (`Speaker 3`: „The electricity contract is in my name.“). Ins Feld gehört ihr Datum, 17.03.1966, **nicht** das des Hauptgesprächspartners.
- **T2#320:** „It goes in my name.“ (Rolf) Ein Datum fehlt aber → [04111cdb]/[6e3005da] = `missing`.
- **Kunden widersprechen sich untereinander:** T2#81–84 (PV), T2#248–251 (Wunschtemperatur 26 °C laut Kundin, der Berater trägt 23 °C ein).
- **Berater-Vorschlag ist kein Kundenwunsch:**
  - T2#261: Der Berater nimmt 2 × 15 kWh = 30 kWh, gewünscht waren 15.
  - T2#275: „I'll put a wallbox in anyway“, obwohl kein E-Auto da ist („Maybe. Not right now.“).
  - T2#132: Der dynamische Tarif kommt vom Berater.
  - Unter [3a610b58] als Planungsannahme kennzeichnen, nicht als Wunsch.
- **T1:** Die Ehefrau kommt erst bei T1#242 dazu. Ihre Aussagen (Rhabarber zieht um, T1#250) haben Gewicht beim Standort.

### K8 – Gesprochene Werte normalisieren
- **Zählernummern** werden buchstabiert und in Gruppen gesprochen. Zur Kontrolle mit der OCR des Fotos abgleichen.
  - T1#151: „One E S Y, one one six one, two zero four nine three seven“ → `1ESY1161204937`
  - T1#155: „One E M H, zero zero one five, eight eight two three zero six“ → `1EMH0015882306`
  - T2#118: „one E S Y, one one six one, eight four two, nine zero seven“ → `1ESY1161842907`
  - T2#121: „One E B Z, zero one zero four, four seven two, three one eight“ → `1EBZ0104472318`
  - T3#126: „one, I, T, R, zero zero five seven, two one four eight, six nine“ → `1ITR0057214869`
- **Zählerstände (OBIS):** „one point eight point zero“ = 1.8.0 (Bezug), „two point eight point zero“ = 2.8.0 (Einspeisung).
- **Maße:** „two fifty-four“ = 2,54 m. „seventy-two wide, one ninety-two high“ = 72 × 192 cm. „one sixty. One point six metres“ = 1,60 m. „Seven forty“ = 7,40 m. „one ten“ = 1,10 m.
- **Geld:** „Forty-nine two sixty-six“ = 49.266 €. „twenty-two five“ = 22.500 €.
- **Engster Durchgang:** Breite und Höhe kommen von verschiedenen Stellen. Das Feld [4de79312] braucht beide Minima mit Ort.

### K9 – Soll-Fotos aus dem Transkript
Jede Ankündigung „I'll take a picture / photo / still …“ ergibt ein Soll-Foto für einen Image-Slot. Fehlt das Foto im Upload, ist der Slot `missing`, mit konkreter Nachforderung.
- **Neu aufgenommene Fotos zeigen ein Qualitätsproblem.** Das bessere Foto in den Slot übernehmen und den Foto-Qualitätscheck [148134d0]/[025b3032] entsprechend setzen.
  - T1#140: „the light's reflecting off the cover. Let me take that again.“ (Zählerschrank)
  - T3#125: „Glare from the lamp. One more from the side.“ (Zähler)
- **Erwartbar fehlende Slots** (kein Fehler des Beraters, aber `missing` melden):
  - Vollmacht [c53e0089]/[ddae4772]: wird in allen drei Fällen nachgereicht (T1#318, T2#323, T3#261).
- **Nicht zutreffend:**
  - Foto 2.8.0 [05b94107] in T1 (T1#154: „nothing fed in yet“) und T3 (keine PV).
  - Solarthermie-Foto [4a8e978c] in T1.

### K10 – Rauschen, das nicht extrahiert werden darf
- **Smalltalk:** Kaffee (T1#0–7, T2#22–26), Eidechse (T1#184–186), Drohnenlizenz (T1#196–197), Telefonat (T2#215–217), Mittagessen (T3#287–288).
- **Politik und Meinungen:** Einspeisevergütung „a joke“, Heizungsgesetz, „companies want three, four times what it costs them“.
- **Verkaufstaktik:** Freie Termine, Förderung sinkt, Angebot 3 Tage gültig (T3#265), andere Solarfirma an der Tür (T1#302–304).
  - Nicht als Fakten über das Haus extrahieren.
  - Optional für den Planer als Kontext zur Verbindlichkeit festhalten: Angebot gültig bis X, Folgetermin.
- **Preise, Förderung, Amortisation:** Kein Checklisten-Feld. Höchstens Zusatzinformation.

---

## 2. Domänen-Flags (müssen als `flags` erscheinen)

| ID | Level | Transkript | Flag | Evidenz |
|---|---|---|---|---|
| F1 | high | T1 | Zählerschrank muss ersetzt werden: alt, Schraubsicherungen, kein Platz für PV, kommt beim Netzbetreiber nicht durch. ~3.500 € | T1#139, T1#156–158 |
| F2 | high | T1 | Heizraum nur 2,02 m hoch → Standard-Pufferspeicher (~2,10 m) passt nicht. Niedrigerer Spezialtank +715 € | T1#102–107 |
| F3 | medium | T1 | Zwei aktive Zähler (Dachboden, ehemalige Wohnung) → zusammenlegen, beide Nummern nötig | T1#143–155 |
| F4 | medium | T1 | Bestehender Gaskessel unterdimensioniert (24 kW, Heizlast ~17,8 kW → WP 19 kW). Haus wird nicht warm. | T1#75–77, T1#87, T1#112 |
| F5 | low | T1 | Dachhindernisse: Gauben auf beiden Seiten, Antenne mit Dachfenster daneben (nicht versetzbar), Garagendach ausgenommen | T1#199–207 |
| F6 | low | T1 | Gasanschluss bleibt für den Herd (nur der Kessel kommt raus) | T1#123–125 |
| F7 | low | T1 | Lichtschacht in der Nähe des Außengeräts? (Eidechse „in the light well“). Abstand zum Kältemittel R290 prüfen. *Niedrige Konfidenz, nur indirekt erwähnt.* | T1#186 |
| F8 | high | T2 | Bestehende PV (Balkonkraftwerk 0,8 kWp, 2024): muss bei der Netzanmeldung angegeben werden. 2.8.0 = 112 kWh. Wechselrichter-Hersteller unbekannt. | T2#83–91, T2#124 |
| F9 | medium | T2 | Bestehende Solarthermie (9 m², 2 Kollektoren defekt, Hersteller insolvent) → Rückbau. Leitungen durchs Treppenhaus müssen dicht verschlossen werden (Kundenanforderung). | T2#13, T2#70–75 |
| F10 | medium | T2 | Langer Leitungsweg 20–25 m über die Decke. Trockenbau muss geöffnet werden, unbekannt was dahinter liegt. Kunde braucht 2 Wochen Vorlauf. Sandsteinwand 50–60 cm + 25 cm Beton. | T2#174–187 |
| F11 | medium | T2 | Anlieferung Außengerät: Seitengang 60 cm bei 56 cm Gerätetiefe + Tor mit Kabeln → über die Garage | T2#195–198 |
| F12 | medium | T2 | Nachbar 7,40 m entfernt. Mögliche Grenzmauer bis 1,75 m. Ratten/Mäuse → Leitungen im Metallkanal. Geplanter Betonbalkon darf nicht blockiert werden. | T2#202–210 |
| F13 | low | T2 | Gemischte Dacheindeckung: Gauben Biberschwanz, Hauptdach Frankfurter Pfanne. Überstand Gartenseite 1,60 m, Wind. Schneefang und Dachtritte versetzen. | T2#58–64, T2#98 |
| F14 | low | T2 | Kunde wünscht Balkongeländer mit Modulen und 2 Klimageräte (nicht im Angebot). Schornstein bleibt für einen Holzofen. | T2#79–80, T2#188, T2#286–287 |
| F15 | high | T3 | Außengerät nur **3,60 m** vom Küchenfenster des Nachbarn (< 5 m) → Schallgutachten bzw. TA Lärm prüfen | T3#166–171 |
| F16 | high | T3 | R290-Sicherheitsabstand: Drainageschacht 1,10 m vom Gerät (Minimum 1 m, sonst Schacht abdichten) | T3#154–163 |
| F17 | medium | T3 | Zählerschrank original von ca. 1980: Tausch unklar, Elektriker muss prüfen. Ferraris-Zähler. | T3#116–123 |
| F18 | medium | T3 | Frühere Grundwasserprobleme (Keller einmal überflutet). Drainage + Pumpenschacht vorhanden. Geräte auf Sockel. | T3#104–107 |
| F19 | medium | T3 | Vorhandene Wanddurchführung nur 10 cm (Lüftung), benötigt ~20 cm → vergrößern oder neue Bohrung. Noch offen. | T3#94–101 |
| F20 | low | T3 | Kunde möchte die neue Solarthermie behalten (Einbindung ~2.000 €, Berater rät ab) | T3#42–51 |
| F21 | low | T3 | Dachgeschoss soll später bewohnbar werden → bei der Auslegung berücksichtigen (FBH gedrosselt) | T3#138–141 |
| – | – | alle | **Kein Asbest, kein Faserzementdach in den Transkripten.** Muss aus den Fotos kommen. | – |

---

## 3. Erwartete Feldwerte je Transkript (Golden Draft)

Format: Wert · Status · Evidenz · Hinweis. „Foto (Soll)“ bedeutet, dass das Transkript ein Foto ankündigt. Mit echten Uploads ist das ein `filled`, wenn das Foto vorhanden ist, sonst `missing`.

### 3.1 T1 – „First appointment - heat pump and PV“ (Becker, freistehend, Gas)

Rahmendaten: Bj. 1958/59, 250 m² + 100 m² Keller (unbeheizt), 3 Etagen + Keller, Raumhöhe 2,54 m, Außenwände ungedämmt, Dach Aufsparrendämmung 14–16 cm (neu), Kellerdecke 12 cm gedämmt, Holzfenster 2-fach, nur Heizkörper, Kachelofen (Holz), Wunschtemperatur 21–22 °C. Strom ~2.700 kWh/Jahr à 37 ct, Gas 46.000 kWh. Heizlast ~17,8 kW → WP 19 kW. PV 24 × 450 W = 10,8 kWp Ost/West, Batterie 10 kWh mit Notstrom.

**PV: Basic customer information**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [6c27d96c] Gewünschte Größe | 10-15 kWp | filled | T1#222, T1#225 („Ten, eleven is plenty“) |
| [b5e75f13] Smart Energy Management | Yes | filled | T1#236–237. Aber: kein dynamischer Tarif (T1#38–41) |
| [9e6950c6] Zeitplan | In 4-6 months | conflict→resolved | T1#12 (ASAP) überschrieben durch T1#294–295 |
| [b9ff8b42] Konkurrenzangebot | – | needs_human | T1#290 („getting more offers“). Das Angebot des Bruders (T1#268) zählt nicht. |
| [3a610b58] Weitere Wünsche | Notstrom wichtig; kein dynamischer Tarif; kein E-Auto/keine Wallbox; nicht das ganze Dach; Gasherd bleibt; Angebot + Wirtschaftlichkeitsrechnung per Mail, zweites Angebot 2 Monate gültig; Finanzierung kein Thema; holt weitere Angebote ein | filled | T1#18, T1#41, T1#225, T1#235, T1#239–241, T1#124, T1#300–301 |

**PV: Building and scaffolding**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [e38f2040] Denkmalschutz | – | missing | Nicht besprochen |
| [f2e029d6] Eigentum | Owner and primary residence | filled (Konfidenz mittel) | Abgeleitet: „when we bought the place“ T1#81, „Just us“ T1#145 |
| [bd6aa2b7] Gerüst möglich | Yes | filled | T1#187–192 |
| [b3d365c5] Foto Gerüstfläche | Foto (Soll): Seite Hecke + Seite Terrasse | – | T1#189, T1#192 |
| [c492d8da] Gebäudeinfo | Freistehend, Bj. 1959, früher Dreifamilienhaus; Hecke 1,50 m von der Wand; Terrasse gepflastert | filled | T1#78, T1#143, T1#189–191 |

**PV: Roof planning**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [1aa2942f] Fotos Dachflächen | Belegen: beide Dachseiten (Ost/West). Nicht belegen: Garagendach, Gaubenflächen | Foto (Soll, Drohne) | T1#207. Achtung T1#204: zuerst Nachbardach geplant |
| [faf31360] Dachneigung | 28° | filled | T1#210 (Drohne) überschreibt T1#208 (~25°) |
| [d9a11fbf] Ziegel | Frankfurt pan tile | filled (Konflikt mit Kundenaussage) | T1#212 gegen T1#211 („beaver tails“). Foto entscheidet. |
| [8386b490] Foto Ziegel | Foto (Soll): Nahaufnahme Ersatzziegel | – | T1#216–218 |

**PV: Meter cabinet**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [9b1143a1] Foto Zählerschrank offen | Foto (Soll), 2. Aufnahme (die erste hatte eine Spiegelung) | – | T1#139–140 |
| [9e18fc3f] Zählerschrank tauschen | Yes | filled | T1#156 → Flag F1 |
| [adf45a2f] Zählerschrank-Nummer | – | needs_human | siehe K6 |

**HP: Basic planning information**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [b4da743f] Warmwasser | Hot water storage tank + Instantaneous water heater | filled | T1#113–116 |
| [1de0a7b5] Solarthermie | No | filled | T1#23–25 (nur gewünscht, nicht vorhanden) |
| [4a8e978c] Foto Solarthermie | – | not_applicable | |
| [aeea755f] Warmwasser-Info | Speicher 160 l (vom Kessel beheizt) für EG/OG; Durchlauferhitzer in der Dachgeschoss-Dusche (nur bei Gästen); reicht bei Besuch manchmal nicht → Hybridspeicher geplant | filled | T1#114–121 |

**HP: Indoor technical feasibility**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [1c1070c9] Fotos Heizung | Foto (Soll): Kessel gesamt + Typenschild (Vaillant, 2004, 24 kW, Gas) | – | T1#109–112 |
| [4de79312] Engster Durchgang | Tür Heizraum 72 cm breit × 192 cm hoch (Zarge); Treppe 85 cm breit; Raumhöhe Heizraum 2,02 m | filled | T1#99–103 |
| [7715652d] Standort Innengerät | Foto (Soll): dort, wo jetzt der Kessel steht | – | T1#126 |
| [409f7ad8] Wanddurchführung innen | Foto (Soll): Kernbohrung ~15 cm über dem Fenster, Gartenseite | – | T1#128–132 |
| [f2efc498] Auffälliges | Niedriger Heizraum → Spezialtank +715 €; Kessel unterdimensioniert; Leitungslänge ~7 m inklusive (100 €/m extra) | filled | T1#105–107, T1#133 |

**HP: Outdoor technical feasibility**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [aaa8f15f] Foto Standort außen | Foto (Soll) mit Umgebung: Garten, „wo der Rhabarber ist“ | – | T1#172–176 |
| [5dd345d5] Wanddurchführung außen | Foto (Soll) | – | T1#171 |
| [a2aa5384] Abstand Nachbar | 10-20 m (14 m gemessen) | filled | T1#180 |
| [ba7ef50f] Info Außenbereich | Bodenaufstellung mit Fundament, ebener Boden; Wandhalterung wäre möglich, aber lauter; Rhabarber wird versetzt (Ehefrau zugestimmt); evtl. Lichtschacht in der Nähe (F7) | filled | T1#174, T1#183, T1#250 |

**Grid operator registration – PV system** (die HP-Variante analog: [6e3005da], [493519fa], [562091a5], [8d990f28], [56a5c6e3], [3f99f655], [8725cdfd], [ddae4772], [025b3032])

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [04111cdb] Geburtsdatum | 17.03.1966 (Ehefrau, Vertragsinhaberin) | filled | T1#312–317, **K7** |
| [5b22bc4f] §14a | Module 1 | filled | T1#163–166 |
| [f44ea8c2] Steuerbox | – | missing | Nicht besprochen |
| [0c08e347] Bestehende PV | No | filled | T1#228–229 (Firmen-PV zählt nicht, K5) |
| [f730f804] Details bestehende PV | – | not_applicable | |
| [02312763] Zählernummer | 1ESY1161204937 | filled | T1#151 |
| [28e68255] Zählerort | Flur, unter der Kellertreppe | filled | T1#136 |
| [4e92c68d] Beide Zählernummern | 1ESY1161204937 (Haupt), 1EMH0015882306 (Dachgeschoss) | filled | T1#151, T1#155 |
| [95a7efc3] Objektart | Single-family house (+ Hinweis ehemaliges Dreifamilienhaus) | filled | T1#141–145 |
| [bbb6898c] Zähler zusammenlegen | Yes | filled | T1#150 |
| [c72e7218] Zählerwechsel | Yes (Zweirichtungszähler) | filled | T1#158 |
| [3f99f655] Zähler beantragen (HP) | No | filled | T1#167 |
| [2541a74d] Foto 1.8.0 | Foto (Soll): Nummer + Stand 37.906 lesbar | – | T1#153 |
| [05b94107] Foto 2.8.0 | – | not_applicable | T1#154 („nothing fed in yet“) |
| [2dd18f63] Foto Hausanschlusskasten | Foto (Soll): grauer Kasten, geschlossen | – | T1#162 |
| [c53e0089] Vollmacht | – | missing (erwartet) | T1#318: wird mit dem Angebot verschickt |
| [148134d0] Foto-Qualitätscheck | „No distracting reflections“ erst nach der zweiten Aufnahme erfüllt | needs_human | T1#140 |

### 3.2 T2 – „First appointment - PV, battery and heat pump“ (Fischer, Altbau, Öl)

Rahmendaten: Ältester Teil 1920, Anbau 1940er, 1999/2000 kernsaniert (Keller von Hand ausgehoben und unterfangen). 350–360 m² inkl. beheiztem Keller, 4 (bis 5) Personen, Raumhöhe 2,35/2,45 m, Dachgeschoss ausgebaut, Spitzboden unbeheizt. Vollziegel > 30 cm + 6 cm Dämmung, Dach 20 cm Zwischensparrendämmung, Kellerdecke Kappendecke ungedämmt, Fenster 2-fach (2000), nur Heizkörper. Strom 6.600–6.700 kWh à 42 ct, Öl 3.500–3.600 l. WP vorläufig 13 kW (evtl. 16). PV 18 kWp (40 × 455 W), Batterie 30 kWh (Vorschlag des Beraters), Wallbox 11 kW, Notstrom.

**PV: Basic customer information**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [6c27d96c] Gewünschte Größe | As much as possible | filled | T2#77, T2#270. Hinweis: draußen 10 kWp genannt (T2#56/268), Planung 18 kWp |
| [b5e75f13] Smart Energy Management | Yes | filled | T2#271–276 („One system, one app.“) |
| [9e6950c6] Zeitplan | In 2-3 months | conflict→resolved | T2#312 (ASAP) → T2#315. Keller erst Ende Oktober frei (T2#314). Alles in einem Durchgang (T2#317). |
| [b9ff8b42] Konkurrenzangebot | – | missing | Nicht besprochen |
| [3a610b58] Weitere Wünsche | Ganzes Dach belegen; Balkongeländer mit Modulen (zurückgestellt); 2 Klimageräte im Dachgeschoss (nicht im Angebot); Batterie 15 kWh gewünscht (Berater plant 30 – **Vorschlag**); Wallbox ist ein **Vorschlag des Beraters**, E-Auto „maybe“; Notstrom; ein System/eine App; alles in einem Durchgang; Angebot schriftlich als PDF für die Bank; Referenzen gewünscht; Schornstein bleibt für Holzofen | filled | T2#39, T2#77–80, T2#258–261, T2#272–277, T2#286–287, T2#317, T2#325, T2#188 |

**PV: Building and scaffolding**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [e38f2040] Denkmalschutz | No | filled | T2#16–17 |
| [f2e029d6] Eigentum | Owner and primary residence | filled (Konfidenz mittel) | Abgeleitet: seit 2000 dort wohnhaft, selbst saniert, T2#20–21, T2#38 |
| [bd6aa2b7] Gerüst möglich | Yes | filled | T2#92–97 |
| [b3d365c5] Foto Gerüstfläche | Foto (Soll): Vorderseite (Gehweg ~2 m) + Gartenseite (Pflaster vor dem Holzbalkon) | – | T2#96–97 |
| [c492d8da] Gebäudeinfo | Bj. 1920/1940er, kernsaniert 2000; Gerüst nur vorne und hinten (T2#231); Schneefang und Dachtritte versetzen; Überstand Gartenseite 1,60 m, windexponiert | filled | T2#19–21, T2#58–59, T2#98 |

**PV: Roof planning**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [1aa2942f] Fotos Dachflächen | Belegen: Westseite (bis auf das Dachfenster), Ostseite oberhalb der Gauben, Fläche der Solarthermie nach Rückbau. Nicht belegen: 4 Gauben (Ostseite), Schornstein | Foto (Soll, Drohne) | T2#54, T2#68–69, T2#269 |
| [faf31360] Dachneigung | ~40° Hauptdach, Gauben flacher | filled (Konfidenz niedrig, Schätzung des Kunden) | T2#61–62. Nicht gemessen. |
| [d9a11fbf] Ziegel | Frankfurt pan tile (Beton, matt) | filled + Hinweis | T2#63–64. Gauben Biberschwanz (K6) |
| [8386b490] Foto Ziegel | Foto (Soll): Vorder- und Rückseite | – | T2#104 |

**PV: Meter cabinet**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [9b1143a1] Foto Zählerschrank offen | Foto (Soll): frontal + seitlich | – | T2#108 |
| [9e18fc3f] Zählerschrank tauschen | No | filled | T2#110–111 (von 2000, freier Zählerplatz) |
| [adf45a2f] Zählerschrank-Nummer | – | needs_human | K6 |

**HP: Basic planning information**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [b4da743f] Warmwasser | Hot water storage tank | filled | T2#154 (Solarspeicher 300 l + 200 l im Kessel) |
| [1de0a7b5] Solarthermie | Yes | filled | T2#13, T2#70 |
| [4a8e978c] Foto Solarthermie | Foto (Soll): Drohnenbild der Kollektoren | – | T2#72 |
| [aeea755f] Warmwasser-Info | Solarthermie 9 m², 2 Reihen, 2 Kollektoren defekt, Hersteller insolvent → Rückbau, Leitungen verschließen (Kunde: „sealed properly“). Neu: 300 l Warmwasser + 80 l Puffer. Kunde zweifelt (2 Duschen morgens, Badewanne 330 l). | filled | T2#13–15, T2#71–75, T2#155–159 |

**HP: Indoor technical feasibility**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [1c1070c9] Fotos Heizung | Foto (Soll): Kessel + Typenschild (Öl-Niedertemperaturkessel, 1997, 35 kW) | – | T2#141–144 |
| [4de79312] Engster Durchgang | Kellertür 76 cm lichte Breite; niedrigste Stelle 185 cm (Gewölbe am Treppenfuß); einziger Zugang über die Treppe | filled | T2#165–171 |
| [7715652d] Standort Innengerät | Foto (Soll): am bisherigen Kesselplatz (Turm + Puffer); Batterie + Wechselrichter in den Tankraum | – | T2#160–164 |
| [409f7ad8] Wanddurchführung innen | Foto (Soll): oben an der Decke in der Ecke (Lagerraum) | – | T2#181 |
| [f2efc498] Auffälliges | Sandstein 50–60 cm + 25 cm Beton; Kanal mit Heiz- und Abwasserleitungen blockiert (nur 12 cm bis zur Tür); Führung an der Decke; Trockenbau öffnet der Kunde selbst (Inhalt unbekannt); 2 Wochen Vorlauf; 2 Leitungen + Leerrohr, 20–25 m; Öltanks ~3.500 l Rest, abpumpen; Schornstein mit Edelstahlrohr bleibt | filled | T2#145, T2#150–152, T2#174–190 |

**HP: Outdoor technical feasibility**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [aaa8f15f] Foto Standort außen | Foto (Soll) mit Umgebung: Hof, entlang der Garagenwand | – | T2#194, T2#211 |
| [5dd345d5] Wanddurchführung außen | Foto (Soll): knapp über dem Garagenfenster | – | T2#212 |
| [a2aa5384] Abstand Nachbar | 5-10 m (7,40 m gemessen) | filled | T2#202 überschreibt T2#200 |
| [ba7ef50f] Info Außenbereich | Erhöhter Betonsockel (Wunsch des Kunden); Anlieferung über die Garage (Seitengang 60 cm, Gerät 56 cm tief, Tor mit Kabeln); mögliche Grenzmauer bis 1,75 m; Ratten/Mäuse → Metallkanal; Leitungen hoch führen (Betonbalkon geplant, Mülltonnen darunter) | filled | T2#194–210 |

**Grid operator registration – PV / HP**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [04111cdb]/[6e3005da] Geburtsdatum | – | missing | T2#319–321: Vertrag auf Rolf, Formular wird nachgereicht |
| [5b22bc4f]/[493519fa] §14a | Module 1 | filled | T2#134–135 |
| [f44ea8c2]/[562091a5] Steuerbox | – | needs_human | T2#136 („our electrician decides that on site“) |
| [0c08e347] Bestehende PV | Yes | filled (Konflikt aufgelöst) | T2#82 („No, nothing“) → T2#83–90. Bestätigt durch 2.8.0 |
| [f730f804] Details bestehende PV | 0,8 kWp (2 × 400 W), 800-W-Mikrowechselrichter, Hersteller unbekannt, 2024, Balkon Dachgeschoss | filled, teilweise | T2#86–90. Hersteller beim Kunden nachfragen. |
| [02312763]/[8d990f28] Zählernummer | 1ESY1161842907 | filled | T2#118 |
| [28e68255]/[56a5c6e3] Zählerort | Keller, Mitte, neben dem Heizraum | filled | T2#106–107 |
| [4e92c68d] Beide Zählernummern | 1ESY1161842907 (Haupt), 1EBZ0104472318 (Mutter) | filled | T2#118, T2#121 |
| [95a7efc3] Objektart | Single-family house (+ Hinweis: faktisch 3 Haushalte, Mutter mit eigenem Zähler) | filled (Konfidenz mittel) | T2#27–36 |
| [bbb6898c] Zähler zusammenlegen | Yes | filled | T2#115–116 |
| [c72e7218] Zählerwechsel | Yes (Smart Meter) | filled | T2#126–128 |
| [3f99f655] Zähler beantragen (HP) | No | filled | T2#129–135 |
| [2541a74d] Foto 1.8.0 | Foto (Soll): Stand 61.874 | – | T2#119–120 |
| [05b94107] Foto 2.8.0 | Foto (Soll): 112 kWh | – | T2#124–125 |
| [2dd18f63] Foto Hausanschlusskasten | Foto (Soll): grauer Kasten, geschlossen | – | T2#137–139 |
| [c53e0089]/[ddae4772] Vollmacht | – | missing (erwartet) | T2#323 |

### 3.3 T3 – „First appointment - replacing oil heating with a heat pump“ (Hoffmann, Reihenmittelhaus, Öl)

Rahmendaten: Bj. ca. 1980, Reihenmittelhaus, ~60 m² pro Etage × 2 + ~30 m² nutzbares Dachgeschoss (Berater schätzt 120 m²). 2 Personen (Rentner, Einkommen > 40k → kein Einkommensbonus). Außenwand 5 cm Polystyrol (Eigenleistung, frühe 80er), Dachbodendecke Beton, Kunststofffenster 2-fach (original), Dach letztes Jahr neu mit 16–18 cm Aufsparrendämmung. **Fußbodenheizung in allen Etagen.** Keller unbeheizt, Raumhöhe Heizraum 2,15 m. Strom 2.500 kWh à 41 ct, Öl ~900 l. WP 5,91 → 6 kW (evtl. 8 kW, +1.300 €). Preis 43.000 €, Förderung ~12.000 € → ~30.500 €.

**PV-Block insgesamt:** Der Kunde will vorerst keine PV (T3#53–57: „First the heating. The PV, I want to wait and see.“). Der PV-Block ist in der Checkliste nicht bedingt eingeblendet. Entweder die Felder auf `not_applicable` setzen, oder nur die Felder füllen, die auch für die Wärmepumpe Sinn ergeben (Gerüst, Ziegel und Dachneigung sind trotzdem bekannt).

**PV: Basic customer information**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [6c27d96c] Gewünschte Größe | – | not_applicable | T3#57 |
| [b5e75f13] Smart Energy Management | – | not_applicable | |
| [9e6950c6] Zeitplan | – | needs_human | Berater schlägt August vor (T3#11, T3#276). Der Kunde hat nicht entschieden, Rückruf Freitag, Termin Montag (T3#271–275). |
| [b9ff8b42] Konkurrenzangebot | – | needs_human | T3#246–248: will mit dem Nachbarn sprechen, der ein Angebot hat (Bosch) |
| [3a610b58] Weitere Wünsche | Solarthermie behalten (Einbindung ~2.000 €, Berater rät ab); PV vielleicht nächstes Jahr; will Fakten statt Versprechen; will Ehefrau und Kinder einbeziehen; will das Angebot (20 Seiten, bereits im Postfach) erst lesen; Angebot nur 3 Tage gültig (Kunde: „dubious“); Förderantrag erst ab Montag | filled | T3#42–57, T3#237, T3#264–283 |

**PV: Building and scaffolding**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [e38f2040] Denkmalschutz | – | missing | Nicht besprochen |
| [f2e029d6] Eigentum | Owner and primary residence | filled (Konfidenz mittel) | T3#213 („We moved in when it was built“) |
| [bd6aa2b7] Gerüst möglich | Yes | filled (Konfidenz mittel, aus der Vorgeschichte) | T3#190–191 (Dachdecker: vorne und hinten) |
| [b3d365c5] Foto Gerüstfläche | – | missing | Kein Foto angekündigt |
| [c492d8da] Gebäudeinfo | Reihenmittelhaus, Bj. ~1980; Gerüst beim Dachdecker im Vorgarten und auf der Terrasse | filled | T3#191, T3#208, T3#213 |

**PV: Roof planning**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [1aa2942f] Fotos Dachflächen | – | missing / not_applicable | Nur die Kollektoren werden fotografiert (T3#181). Reine Südseite hinten, 2 Dachfenster (T3#53, T3#144) |
| [faf31360] Dachneigung | 35° | filled (Konflikt aufgelöst) | T3#285 (Rechnung) überschreibt T3#187 (40°) |
| [d9a11fbf] Ziegel | Pantile (Ton, rot) | filled | T3#189 |
| [8386b490] Foto Ziegel | – | missing | Kein Foto angekündigt |

**PV: Meter cabinet**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [9b1143a1] Foto Zählerschrank offen | Foto (Soll) | – | T3#118 |
| [9e18fc3f] Zählerschrank tauschen | Not sure | filled | T3#119 („the electrician has to look at that“) → Flag F17 |
| [adf45a2f] Zählerschrank-Nummer | – | needs_human | K6 |

**HP: Basic planning information**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [b4da743f] Warmwasser | Hot water storage tank + Instantaneous water heater | filled | T3#80 (300 l, 2 Wärmetauscher), T3#142–143 (Dachgeschoss-Waschbecken) |
| [1de0a7b5] Solarthermie | Yes | filled | T3#32, T3#181–183 |
| [4a8e978c] Foto Solarthermie | Foto (Soll): 3 Flachkollektoren | – | T3#181 |
| [aeea755f] Warmwasser-Info | Flachkollektoren seit letztem Jahr (alte Röhrenkollektoren waren wegen Solarflüssigkeit verstopft); seit Ende April läuft der Brenner kaum; Zirkulationspumpe mit Zeitschaltuhr; Solarstation neu; der Kunde will die Solarthermie behalten | filled | T3#26–51, T3#80–83 |

**HP: Indoor technical feasibility**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [1c1070c9] Fotos Heizung | Foto (Soll): gesamt + Typenschild (Viessmann Vitola 200, 2005, 22 kW, Öl) | – | T3#73–77 |
| [4de79312] Engster Durchgang | Schmalste Stelle: Heizraumtür 71 cm (Höhe 198 cm). Niedrigste Stelle: Balken an der Treppe 185 cm. Raumhöhe Heizraum 2,15 m. | filled | T3#63, T3#68, T3#70, T3#111 |
| [7715652d] Standort Innengerät | Foto (Soll): Kesselplatz an der Vorderwand (Küche darüber) | – | T3#89–91 |
| [409f7ad8] Wanddurchführung innen | Foto (Soll): vorhandenes 10-cm-Lüftungsloch in der Ecke. Benötigt ~20 cm: vergrößern oder neu bohren, noch offen. | – | T3#94–101 |
| [f2efc498] Auffälliges | Grundwasserprobleme früher, Drainage + Pumpenschacht; Wand Betonstein 30 cm + Außendämmung; FBH überall (gut für WP); Dachgeschoss soll bewohnbar werden (FBH gedrosselt); Kessel war überdimensioniert; 3 × 1.000-l-Kunststofftanks entsorgen; Foto Verteiler (T3#137) | filled | T3#78–79, T3#85, T3#102–107, T3#132–141 |

**HP: Outdoor technical feasibility**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [aaa8f15f] Foto Standort außen | Foto (Soll) mit Umgebung: vorne unter dem Küchenfenster (die andere Seite ist zu eng, Treppe) | – | T3#146–151 |
| [5dd345d5] Wanddurchführung außen | Foto (Soll): unter dem Fenster, leicht links | – | T3#152 |
| [a2aa5384] Abstand Nachbar | < 5 m (3,60 m zum Küchenfenster) | filled (Konflikt aufgelöst) | T3#169 überschreibt T3#167 → Flag F15 |
| [ba7ef50f] Info Außenbereich | Drainageschacht 1,10 m entfernt (R290 ≥ 1 m oder abdichten); nicht über den Versorgungsleitungen; Betonplatte + Einzelfundamente; Kondensat versickern lassen oder in den Abfluss, unter dem Dachüberstand | filled | T3#146–177 |

**Grid operator registration – PV / HP**

| Item | Wert | Status | Evidenz / Hinweis |
|---|---|---|---|
| [04111cdb]/[6e3005da] Geburtsdatum | 11.02.1946 | filled | T3#253–254 |
| [5b22bc4f]/[493519fa] §14a | Module 1 | filled | T3#255–258 (Modul 2 abgelehnt: „Keep it simple“) |
| [f44ea8c2]/[562091a5] Steuerbox | EEBUS (digital) | filled | T3#259 |
| [0c08e347] Bestehende PV | No | filled | Balkonkraftwerk nur vorgeschlagen (T3#52) |
| [f730f804] Details bestehende PV | – | not_applicable | |
| [02312763]/[8d990f28] Zählernummer | 1ITR0057214869 | filled | T3#126 |
| [28e68255]/[56a5c6e3] Zählerort | Flur an der Treppe | filled (kleiner Widerspruch) | T3#113 („in the hall, by the stairs“) gegen T3#254 („cellar hallway“) |
| [4e92c68d] Beide Zählernummern | – | not_applicable | Nur ein Zähler (T3#128–129) |
| [95a7efc3] Objektart | Single-family house + Hinweis Reihenmittelhaus | needs_human / filled | K6 |
| [bbb6898c] Zähler zusammenlegen | No | filled | T3#129 |
| [c72e7218] Zählerwechsel | Yes (Ferraris → digital, durch den Netzbetreiber) | filled | T3#121–123 |
| [3f99f655] Zähler beantragen (HP) | No | filled | T3#258–259 |
| [2541a74d]/[8725cdfd] Foto 1.8.0 | Foto (Soll): 2. Aufnahme von der Seite, Stand 48.213 | – | T3#124–126 |
| [05b94107] Foto 2.8.0 | – | not_applicable | keine PV |
| [2dd18f63] Foto Hausanschlusskasten | Foto (Soll): grauer Kasten unten | – | T3#130 |
| [c53e0089]/[ddae4772] Vollmacht | – | missing (erwartet) | T3#261 („when you decide“) |
| [148134d0]/[025b3032] Foto-Qualitätscheck | Blendung bei der ersten Zähleraufnahme | needs_human | T3#125 |

---

## 4. Vergleich der drei Fälle (Testabdeckung)

Wenn alle drei Transkripte durchlaufen, zeigt die Pipeline jede Antwortvariante mindestens einmal:

| Feld | T1 | T2 | T3 | Deckt ab |
|---|---|---|---|---|
| Zählerschrank tauschen | Yes | No | Not sure | Alle 3 Radio-Optionen |
| Abstand Nachbar | 10-20 m | 5-10 m | < 5 m | Schätzung gegen Messung, Lärm-Flag |
| Bestehende PV | No (Falle: Firmen-PV) | Yes (Falle: zuerst verneint) | No (Falle: nur Vorschlag) | K4, K5 |
| Solarthermie | No (Falle: nur Wunsch) | Yes (Rückbau) | Yes (behalten) | K5 |
| Warmwasser (Checkbox) | 2 Häkchen | 1 Häkchen | 2 Häkchen | Spät erwähnte Info |
| Zähler zusammenlegen | Yes | Yes | No | |
| Zeitplan | 4-6 months (korrigiert) | 2-3 months (korrigiert) | needs_human | K3 |
| Geburtsdatum | filled (Ehefrau!) | missing | filled | K7 |
| Steuerbox | missing | needs_human | EEBUS | Alle drei Status |
| Dachneigung | Drohne korrigiert | Kundenschätzung | Rechnung korrigiert | K1 |
| Ziegel | Kunde irrt | gemischt | eindeutig | K2, K6 |
| Denkmalschutz | missing | No | missing | Lücken |

## 5. Empfohlene Verarbeitungsregeln (für Prompt und Code)

1. **Fakten extrahieren**, jeder Fakt mit diesen Feldern: `{field_candidates, value, unit, segment_idx, timeSeconds, speaker, role, source_kind: estimate|measurement|document|photo_reading|statement, target_entity: this_house|other, is_wish|is_proposal|is_fact}`.
2. **Rollen ableiten:** Wer erklärt, misst und fotografiert, ist der Berater. Ein Sprecher, der nur in einem Video- oder Zitatblock auftritt, wird als `other_entity` markiert.
3. **Werte auflösen**, pro Feld: Messung/Dokument/Foto > Berater > Kunde. Bei gleicher Stufe gewinnt der spätere Wert. Unterlegene Fakten bleiben als Evidenz mit `superseded_by`.
4. **Konflikt melden**, wenn zwei Fakten gleicher Stufe widersprechen und keiner zeitlich später korrigiert wurde (z. B. Kunde A gegen Kunde B), oder wenn ein Foto der aufgelösten Aussage widerspricht.
5. **Optionen zuordnen:** Wenn kein Wert sauber auf eine Option passt → `needs_human` mit Begründung, nicht die „nächstbeste“ Option raten.
6. **Soll-Fotos** aus den Ankündigungen ableiten und dem Image-Slot zuordnen. Neue Aufnahme nach „reflecting/glare/again“ = Qualitätsproblem beim ersten Foto.
7. **Bedingte Relevanz:** Wenn ein Produkt explizit abgelehnt oder vertagt wird, dessen Felder auf `not_applicable` setzen statt `missing`.
8. **Doppelte Felder** (PV- und HP-Netzanmeldung) aus derselben Fakten-Quelle befüllen und auf Gleichheit prüfen.
9. **Normalisierung:** buchstabierte Zählernummern → alphanumerischer String, gesprochene Zahlen → Zahl + Einheit, OBIS-Codes erkennen.
10. **Flags** aus Domänenregeln erzeugen (siehe Abschnitt 2), unabhängig davon, ob ein Feld dafür existiert.
