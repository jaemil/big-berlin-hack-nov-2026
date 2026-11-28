# Transkript-Analyse: Was die App erkennen muss

Kurzfassung für Menschen. Die vollständige Analyse mit Belegstellen und erwarteten Feldwerten je Transkript (für Agents, Tests und Prompt-Design) steht in **[transcript-analysis-detailed.md](./transcript-analysis-detailed.md)**.

Grundlage: `data/reonic/transcript-1..3.json` und `data/reonic/checklist.example.en.json`.

## Die drei Besuche

| | T1 | T2 | T3 |
|---|---|---|---|
| Haus | Freistehend, Bj. 1958/59, Gas | Altbau 1920 (2000 kernsaniert), Öl | Reihenmittelhaus, Bj. 1980, Öl |
| Vorhaben | Wärmepumpe + PV + Batterie | PV + Batterie + Wärmepumpe + Wallbox | nur Wärmepumpe (PV „vielleicht später“) |
| Kritischster Punkt | Zählerschrank muss raus, Heizraum nur 2,02 m hoch | Verstecktes Balkonkraftwerk, langer Leitungsweg | Nachbar nur 3,60 m entfernt, Abstand zum Schacht wegen R290 knapp |

## Die 8 Fallen

1. **Schätzung gegen Messung:** Erst wird geschätzt, später gemessen. Der gemessene Wert gilt.
   *Beispiel: „six metres at least“ → gemessen 3,60 m → Feld „< 5 m“ statt „5–10 m“.*
2. **Der Kunde irrt, der Berater korrigiert:** zum Beispiel Ziegelart, Anzahl aktiver Zähler.
   *Beispiel: „just the one“ → tatsächlich zwei Zähler → Zusammenlegen nötig.*
3. **Später gilt mehr als früher:** Am Anfang „so schnell wie möglich“, am Ende „frühestens nächstes Jahr“.
4. **Versteckte Fakten:** Die Frau sagt „keine PV“, der Mann erinnert sich an das Balkonkraftwerk des Sohnes. Der Zählerstand 2.8.0 bestätigt das.
5. **Falsches Objekt:** Referenzvideo eines anderen Kunden, ein vermietetes Haus, PV-Anlagen in der Firma, das Angebot des Bruders. Solche Aussagen dürfen nicht in die Checkliste.
6. **Die Optionen passen nicht:** Gemischte Ziegel, „offiziell Einfamilienhaus, faktisch drei Haushalte“, ein Reihenmittelhaus, für das es keine Option gibt. Hier muss ein Mensch entscheiden.
7. **Wer spricht, zählt:** Den Stromvertrag hat die Ehefrau, also gehört ihr Geburtsdatum ins Feld. Vorschläge des Beraters (Wallbox, 30-kWh-Batterie) sind keine Kundenwünsche.
8. **Lücken sind normal:** Vollmacht kommt später, Geburtsdatum fehlt, Steuerbox nicht besprochen. Die App soll das melden, nicht raten.

## Warnhinweise, die die App in den Testdaten finden muss

- **T1:** Zählerschrank tauschen (~3.500 €), Heizraum 2,02 m hoch → niedrigerer Spezialtank (+715 €), zwei aktive Zähler
- **T2:** Bestehende PV (Balkonkraftwerk, muss angemeldet werden), Solarthermie wird abgebaut, 20–25 m Leitungsweg, Durchgang 60 cm bei 56 cm Gerätetiefe, Ratten
- **T3:** Nachbarfenster 3,60 m entfernt (Lärm), R290-Abstand zum Drainageschacht 1,10 m (Minimum 1 m), frühere Grundwasserprobleme, Zählerschrank „unklar“, vorhandenes Wandloch zu klein

**Nicht in den Transkripten:** Asbest. Das muss über die Fotos kommen.

## Was das für die Pipeline heißt

- Aus jeder Aussage einen **Fakt mit Herkunft** machen: Sprecher, Zeitpunkt, Art (geschätzt, gemessen oder Dokument), Objekt (dieses Haus oder anderes).
- **Pro Feld eine Regel**, welcher Fakt gewinnt: Messung oder Dokument vor Schätzung, Berater vor Kunde, später vor früher, Foto vor Aussage.
- **Aus „I'll take a picture of …“ eine Soll-Liste von Fotos ableiten** und mit den hochgeladenen Fotos abgleichen. Fehlt eines, ist das Feld `missing`. Wird ein Foto neu aufgenommen, war das erste schlecht.
- **Statuswerte sauber trennen:** `filled`, `conflict`, `needs_human` (Option passt nicht), `missing` und `not_applicable` (zum Beispiel der PV-Block in T3).
