# Stimmt so

Öffnet Rechnungen als PDF oder XML (XRechnung, ZUGFeRD und normale PDFs), rechnet jede Zahl nach, korrigiert Rechenfehler auf Knopfdruck, prüft die Pflichtangaben und schlägt die Buchung vor. Alles läuft im Browser, es wird nichts hochgeladen.

**Live:** [stimmt-so.pages.dev](https://stimmt-so.pages.dev)

## Mein Teil

Ich habe das Thema ausgesucht und die App getestet. Dabei fiel mir auf, dass normale PDFs nicht funktionieren und dass man Fehler gleich korrigieren und die Rechnung weitergeben will. Beides ist jetzt drin. Der Code entstand mit Claude, das steht auch im Verlauf.

## Starten

```bash
npm install
npm run dev
npm test
```

## Aufbau

| Ort | Aufgabe |
| --- | --- |
| `src/kern/zahl.ts` | Genaues Rechnen mit Geld über ganze Zahlen, kaufmännisches Runden, Zahlendreher |
| `src/kern/lesen.ts` | Übersetzt UBL und CII in ein gemeinsames Modell |
| `src/kern/pdf.ts` | Holt die eingebettete E-Rechnung aus einem PDF, sonst den Text mit seinen Koordinaten |
| `src/kern/ausText.ts` | Macht aus diesem Text wieder Tabelle, Anschriften und Summen |
| `src/kern/pruefen.ts` | Alle Prüfregeln, jede mit Quelle |
| `src/kern/korrigieren.ts` | Rechnet falsche Beträge neu aus, mit denselben Regeln wie die Prüfung |
| `src/kern/vorschlag.ts` | Schreibt den Korrekturvorschlag als PDF und die Nachricht an den Verkäufer |
| `src/kern/buchen.ts` | Kontenvorschlag nach SKR03, Buchungssatz, CSV |
| `src/ui` | Beleg, Rechenstreifen, Urteil und T-Konten |

## Entscheidungen

- **Beträge sind `bigint`, keine Kommazahlen.** `0.1 + 0.2` ist in JavaScript nicht `0.3`, das wäre bei Centbeträgen ein Fehler.
- **Jede Regel prüft nur ihren eigenen Schritt.** Ist die Steuer falsch, aber das Brutto passend dazu addiert, erscheint ein Fehler und nicht vier.
- **Konten kommen aus festen Stichwörtern, nicht von einer KI.** So ist jeder Vorschlag nachvollziehbar. Kennt das Programm nichts Passendes, sagt es das.
- **PDFs liest der Browser selbst.** Der PDF-Leser wird erst beim ersten PDF geladen, die Datei verlässt den Rechner nicht.
- **Die Korrektur ändert nur Berechnetes.** Menge, Preis und Steuersatz gelten als richtig. Fehlende Angaben werden nie erfunden, und berichtigen darf eine Rechnung nur, wer sie ausgestellt hat.
- **Fehlerhafte Rechnungen lassen sich nicht als Buchung speichern.**

## Quellen

- [§ 14 UStG](https://www.gesetze-im-internet.de/ustg_1980/__14.html), Absatz 4: Pflichtangaben
- [Regeln der EN 16931](https://docs.peppol.eu/poacc/billing/3.0/bis/)

## Grenzen

Normale PDFs werden über feste Regeln gelesen, das klappt nicht bei jedem Aufbau. Keine Scans, keine Bruttopreise, keine Gutschriften, keine Sonderfälle wie Kleinbetragsrechnung oder Umkehr der Steuerschuld. Ersetzt weder den offiziellen Validator noch eine Steuerberatung. Alle Beispielrechnungen sind erfunden.
