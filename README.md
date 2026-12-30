# Stimmt so

Öffnet E-Rechnungen (XRechnung und andere Rechnungen nach EN 16931), rechnet jede Zahl nach, prüft die Pflichtangaben und schlägt die Buchung vor. Alles läuft im Browser, es wird nichts hochgeladen.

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
| `src/kern/pruefen.ts` | Alle Prüfregeln, jede mit Quelle |
| `src/kern/buchen.ts` | Kontenvorschlag nach SKR03, Buchungssatz, CSV |
| `src/ui` | Beleg, Rechenstreifen, Urteil und T-Konten |

## Entscheidungen

- **Beträge sind `bigint`, keine Kommazahlen.** `0.1 + 0.2` ist in JavaScript nicht `0.3`, das wäre bei Centbeträgen ein Fehler.
- **Jede Regel prüft nur ihren eigenen Schritt.** Ist die Steuer falsch, aber das Brutto passend dazu addiert, erscheint ein Fehler und nicht vier.
- **Konten kommen aus festen Stichwörtern, nicht von einer KI.** So ist jeder Vorschlag nachvollziehbar. Kennt das Programm nichts Passendes, sagt es das.
- **Fehlerhafte Rechnungen lassen sich nicht als Buchung speichern.**

## Quellen

- [§ 14 UStG](https://www.gesetze-im-internet.de/ustg_1980/__14.html), Absatz 4: Pflichtangaben
- [Regeln der EN 16931](https://docs.peppol.eu/poacc/billing/3.0/bis/)

## Grenzen

Keine PDF-Dateien (ZUGFeRD), keine Gutschriften, keine Sonderfälle wie Kleinbetragsrechnung oder Umkehr der Steuerschuld. Ersetzt weder den offiziellen Validator noch eine Steuerberatung. Alle Beispielrechnungen sind erfunden.
