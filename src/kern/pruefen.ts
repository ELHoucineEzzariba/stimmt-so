import type { Partei, Rechnung } from "./rechnung";
import { EINS, istZahlendreher, lies, malPreis, prozent, schreibe, summe } from "./zahl";

export type Gruppe = "Pflichtangaben" | "Rechenprobe" | "Hinweise";

export type Ergebnis = {
  id: string;
  gruppe: Gruppe;
  titel: string;
  /** Norm oder Gesetz, auf das sich die Prüfung stützt. */
  quelle: string;
  status: "ok" | "fehler" | "hinweis";
  /** Kurzer Wert für den Rechenstreifen. */
  wert: string;
  erwartet?: string;
  text?: string;
  /** Felder auf der Rechnung, die dazugehören. */
  felder: string[];
};

const vorhanden = (...werte: (string | null)[]) => werte.every((w) => !!w?.trim());

function differenz(ist: bigint, soll: bigint): string {
  const abstand = ist > soll ? ist - soll : soll - ist;
  const satz = `Differenz ${schreibe(abstand)}`;
  return istZahlendreher(ist, soll) ? `${satz}, vermutlich ein Zahlendreher` : satz;
}

/** Prüfsumme nach ISO 13616: Buchstaben werden Zahlen, der Rest bei Teilung durch 97 muss 1 sein. */
export function ibanGueltig(iban: string): boolean {
  const roh = iban.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(roh)) return false;
  const ziffern = (roh.slice(4) + roh.slice(0, 4)).replace(/[A-Z]/g, (b) => String(b.charCodeAt(0) - 55));
  return BigInt(ziffern) % 97n === 1n;
}

export function pruefe(r: Rechnung): Ergebnis[] {
  return [...pflichtangaben(r), ...rechenprobe(r), ...hinweise(r)];
}

function pflichtangaben(r: Rechnung): Ergebnis[] {
  const angabe = (
    id: string, nummer: number, titel: string, felder: string[], da: boolean, text: string,
  ): Ergebnis => ({
    id, titel, felder,
    gruppe: "Pflichtangaben",
    quelle: `§ 14 Abs. 4 Nr. ${nummer} UStG`,
    status: da ? "ok" : "fehler",
    wert: da ? "da" : "fehlt",
    text: da ? undefined : r.format === "PDF" ? `${text}. Steht die Angabe doch im PDF, trag sie auf dem Beleg nach` : text,
  });
  const anschrift = (p: Partei) => vorhanden(p.name, p.strasse, p.plz, p.ort);

  return [
    angabe("verkaeufer", 1, "Name und Anschrift Verkäufer", ["verkaeufer"], anschrift(r.verkaeufer),
      "Der vollständige Name und die vollständige Anschrift gehören auf die Rechnung"),
    angabe("kaeufer", 1, "Name und Anschrift Käufer", ["kaeufer"], anschrift(r.kaeufer),
      "Auch der Empfänger muss mit vollständigem Namen und Anschrift dastehen"),
    angabe("steuernummer", 2, "Steuernummer oder USt-IdNr.", ["steuernummer"],
      vorhanden(r.verkaeufer.ustId) || vorhanden(r.verkaeufer.steuernummer),
      "Eine der beiden Nummern des Verkäufers reicht, hier fehlen beide"),
    angabe("datum", 3, "Rechnungsdatum", ["datum"], vorhanden(r.datum), "Ohne Ausstellungsdatum ist die Rechnung unvollständig"),
    angabe("nummer", 4, "Rechnungsnummer", ["nummer"], vorhanden(r.nummer), "Jede Rechnung braucht eine einmalige Nummer"),
    angabe("leistung", 5, "Menge und Art der Leistung",
      r.positionen.flatMap((p, i) => (vorhanden(p.name, p.menge) ? [] : [`pos.${i}.menge`])),
      r.positionen.length > 0 && r.positionen.every((p) => vorhanden(p.name, p.menge)),
      "Bei jeder Position muss stehen, was in welcher Menge geliefert wurde"),
    angabe("zeitpunkt", 6, "Zeitpunkt der Leistung", ["zeitpunkt"],
      vorhanden(r.leistungsdatum) || vorhanden(r.leistungVon, r.leistungBis),
      "Es fehlt, wann geliefert oder geleistet wurde. Beim Verkäufer nachfragen"),
  ];
}

function rechenprobe(r: Rechnung): Ergebnis[] {
  const probe = (
    id: string, titel: string, quelle: string, feld: string, ist: string | null, soll: bigint | null,
  ): Ergebnis => {
    const wert = lies(ist);
    const basis = { id, titel, quelle, gruppe: "Rechenprobe" as const, felder: [feld] };
    if (wert === null || soll === null) {
      return {
        ...basis, status: "fehler", wert: "fehlt", text: "Hier fehlt eine Zahl, oder sie ist nicht lesbar",
        erwartet: soll === null ? undefined : schreibe(soll),
      };
    }
    if (wert === soll) return { ...basis, status: "ok", wert: schreibe(wert) };
    return { ...basis, status: "fehler", wert: schreibe(wert), erwartet: schreibe(soll), text: differenz(wert, soll) };
  };
  /** Summiert nur, wenn wirklich alle Zahlen lesbar sind. */
  const alle = (werte: (string | null)[]) => {
    const zahlen = werte.map(lies);
    return zahlen.some((z) => z === null) ? null : summe(zahlen as bigint[]);
  };
  const plus = (...werte: (bigint | null)[]) =>
    werte.some((w) => w === null) ? null : summe(werte as bigint[]);
  const minus = (wert: bigint | null) => (wert === null ? null : -wert);
  const s = r.summen;
  const anpassung = (liste: Rechnung["anpassungen"]) =>
    plus(alle(liste.filter((a) => a.zuschlag).map((a) => a.betrag)),
      minus(alle(liste.filter((a) => !a.zuschlag).map((a) => a.betrag))));

  const positionen = r.positionen.map((p, i) => {
    const menge = lies(p.menge);
    const preis = lies(p.preis);
    const basismenge = p.basismenge === null ? EINS : lies(p.basismenge);
    const soll =
      menge === null || preis === null || !basismenge ? null : malPreis(menge, preis, basismenge) + (lies(p.nachlass) ?? 0n);
    return probe(`position-${i}`, `Position ${i + 1}: Menge × Preis`, "Eigene Rechenprobe", `pos.${i}.netto`, p.netto, soll);
  });

  const gleicherSatz = (a: { kategorie: string | null; satz: string | null }, b: typeof a) =>
    a.kategorie === b.kategorie && (lies(a.satz) ?? 0n) === (lies(b.satz) ?? 0n);

  const steuern = r.steuern.flatMap((zeile, i) => {
    const basis = lies(zeile.basis);
    const satz = lies(zeile.satz) ?? 0n;
    const name = `${schreibe(satz, 0)} %`;
    const ergebnisse = [
      probe(`basis-${i}`, `Netto zu ${name}`, "EN 16931, BR-S-08", `steuer.${i}.basis`, zeile.basis,
        plus(alle(r.positionen.filter((p) => gleicherSatz(p, zeile)).map((p) => p.netto)),
          anpassung(r.anpassungen.filter((a) => gleicherSatz(a, zeile))))),
      probe(`steuer-${i}`, `${name} Umsatzsteuer`, "EN 16931, BR-CO-17", `steuer.${i}.betrag`, zeile.betrag,
        basis === null ? null : prozent(basis, satz)),
    ];
    if (zeile.kategorie === "E") {
      ergebnisse.push({
        id: `befreiung-${i}`, titel: "Grund der Steuerbefreiung", quelle: "§ 14 Abs. 4 Nr. 8 UStG",
        gruppe: "Rechenprobe", felder: [`steuer.${i}.betrag`],
        status: zeile.grund ? "ok" : "fehler", wert: zeile.grund ? "da" : "fehlt",
        text: zeile.grund ? undefined : "Wer keine Steuer berechnet, muss den Grund nennen",
      });
    }
    return ergebnisse;
  });

  const ergebnisse = [
    ...positionen,
    probe("summe-positionen", "Summe der Positionen", "EN 16931, BR-CO-10", "summen.positionen", s.positionen,
      alle(r.positionen.map((p) => p.netto))),
    probe("netto", "Netto nach Zu- und Abschlägen", "EN 16931, BR-CO-13", "summen.netto", s.netto,
      plus(alle(r.positionen.map((p) => p.netto)), anpassung(r.anpassungen))),
    ...steuern,
    probe("steuer", "Umsatzsteuer gesamt", "EN 16931, BR-CO-14", "summen.steuer", s.steuer,
      r.steuern.length > 0 ? alle(r.steuern.map((z) => z.betrag)) : null),
    probe("brutto", "Netto + Steuer", "EN 16931, BR-CO-15", "summen.brutto", s.brutto, plus(lies(s.netto), lies(s.steuer))),
    probe("faellig", "Zahlbetrag", "EN 16931, BR-CO-16", "summen.faellig", s.faellig,
      plus(lies(s.brutto), minus(lies(s.bezahlt ?? "0")), lies(s.rundung ?? "0"))),
  ];
  // Ohne lesbare Positionen gibt es nichts, womit sich die Summen vergleichen lassen
  return r.positionen.length > 0 ? ergebnisse : ergebnisse.filter((e) => !/^(summe-positionen|netto|basis-\d+)$/.test(e.id));
}

function hinweise(r: Rechnung): Ergebnis[] {
  const hinweis = (id: string, titel: string, quelle: string, feld: string, ok: boolean, wert: string, text: string): Ergebnis => ({
    id, titel, quelle, gruppe: "Hinweise", felder: [feld], status: ok ? "ok" : "hinweis", wert, text: ok ? undefined : text,
  });
  const liste: Ergebnis[] = [];

  if (r.iban) {
    const ok = ibanGueltig(r.iban);
    liste.push(hinweis("iban", "Prüfziffer der IBAN", "ISO 13616", "iban", ok, ok ? "passt" : "falsch",
      "Die IBAN enthält einen Tippfehler. Nicht überweisen, erst nachfragen"));
  }
  if (r.verkaeufer.land === "DE" && r.kaeufer.land === "DE") {
    const ueblich = r.steuern.every((s) => [0n, 7n * EINS, 19n * EINS].includes(lies(s.satz) ?? 0n));
    liste.push(hinweis("satz", "Steuersatz in Deutschland üblich", "§ 12 UStG", "steuer.0.betrag", ueblich, ueblich ? "ja" : "nein",
      "In Deutschland gelten in der Regel 19 oder 7 Prozent"));
  }
  if (r.kennung?.toLowerCase().includes("xrechnung")) {
    const ok = !!r.kaeuferreferenz;
    liste.push(hinweis("referenz", "Käuferreferenz", "XRechnung, BR-DE-15", "referenz", ok, ok ? "da" : "fehlt",
      "XRechnung verlangt eine Käuferreferenz, bei Behörden die Leitweg-ID"));
  }
  return liste;
}

