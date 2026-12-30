import { Lesefehler } from "./lesen";
import { ibanGueltig } from "./pruefen";
import type { Partei, Position, Rechnung } from "./rechnung";
import { lies, schreibe, summe } from "./zahl";

/** Ein Stück Text mit linker und rechter Kante, Höhe auf der Seite und Schriftgröße. */
export type Zelle = { text: string; von: number; bis: number; y: number; groesse: number };
export type Zeile = Zelle[];

const BETRAG = /(?<![\d.,])-?(?:\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})(?![.,]?\d)(?!\s?%)/g;
const MONATE = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
const DATUM = String.raw`\d{1,2}\.\s?\d{1,2}\.\s?(?:\d{4}|\d{2})(?!\d)|\d{4}-\d{2}-\d{2}|\d{1,2}\.\s?(?:Jan|Feb|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez)[a-zä]*\.?\s\d{4}`;

/** Deutsche (1.234,56) und englische (1,234.56) Schreibweise in die der XML. */
export function zahlAusText(text: string): string | null {
  const roh = /-?\d[\d.,]*/.exec(text)?.[0].replace(/[.,]$/, "");
  if (!roh) return null;
  const komma = roh.lastIndexOf(",");
  const punkt = roh.lastIndexOf(".");
  // Ein einzelner Punkt vor genau drei Ziffern trennt Tausender
  const dezimal = komma >= 0 && punkt >= 0 ? Math.max(komma, punkt) : komma >= 0 ? komma : /^-?\d{1,3}(\.\d{3})+$/.test(roh) ? -1 : punkt;
  const ganz = (dezimal < 0 ? roh : roh.slice(0, dezimal)).replace(/[.,]/g, "");
  return dezimal < 0 ? ganz : `${ganz}.${roh.slice(dezimal + 1)}`;
}

export function tagAusText(text: string): string | null {
  const treffer = new RegExp(DATUM, "i").exec(text)?.[0];
  if (!treffer) return null;
  if (/^\d{4}-/.test(treffer)) return treffer;
  const [t, m, j] = treffer.split(/[.\s]+/).filter(Boolean) as [string, string, string];
  const monat = /^\d/.test(m) ? Number(m) : MONATE.indexOf(m.slice(0, 3).toLowerCase()) + 1;
  if (monat < 1 || monat > 12 || Number(t) < 1 || Number(t) > 31) return null;
  return `${j.length === 2 ? `20${j}` : j}-${String(monat).padStart(2, "0")}-${t.padStart(2, "0")}`;
}

const textVon = (zeile: Zeile) => zeile.map((z) => z.text).join(" ");
const betraege = (text: string) => (text.match(BETRAG) ?? []).map((b) => zahlAusText(b)!);

/** Sucht eine Beschriftung und den Wert dahinter oder in derselben Spalte darunter. */
function wertZu(zeilen: Zeile[], beschriftung: RegExp, wert: RegExp): string | null {
  for (const [i, zeile] of zeilen.entries()) {
    const text = textVon(zeile);
    const treffer = beschriftung.exec(text);
    if (!treffer) continue;
    const dahinter = wert.exec(text.slice(treffer.index + treffer[0].length).replace(/^[\s:.#]+/, ""));
    if (dahinter?.index === 0) return dahinter[0];
    const zelle = zeile.find((z) => beschriftung.test(z.text));
    // Bricht der Wert in seiner Zelle um, steht er halb über und halb unter der Beschriftung
    const umbrochen = zelle && zeilen.slice(Math.max(0, i - 1), i + 2).flat()
      .filter((z) => z.von >= zelle.bis && Math.abs(z.y - zelle.y) < zelle.groesse * 0.8).map((z) => z.text).join(" ");
    const daneben = umbrochen && wert.exec(umbrochen);
    if (daneben && daneben.index === 0) return daneben[0];
    const darunter = zeilen[i + 1]?.find((z) => zelle && z.von < zelle.bis && z.bis > zelle.von);
    const unten = darunter && wert.exec(darunter.text);
    if (unten?.index === 0) return unten[0];
  }
  return null;
}

/* Tabelle */

type Spalte = "pos" | "name" | "menge" | "einheit" | "preis" | "satz" | "netto";
const SPALTEN: [Spalte, RegExp][] = [
  ["pos", /^(pos\b|position$|nr\.?$|#$|lfd)/i],
  ["preis", /einzel|stückpreis|^preis|^e-preis|\bep\b|unit price|^price|^rate$|stundensatz/i],
  ["satz", /^(ust|mwst|umsatzsteuer|steuer|vat|tax)/i],
  ["netto", /^(gesamt|betrag|summe|netto|total|amount|gp\b|g-preis|zeilensumme)/i],
  ["menge", /^(menge|anzahl|anz|qty|quantity|stunden|stück$)/i],
  ["einheit", /^(einheit|einh|me$|unit$)/i],
  ["name", /^(bezeichnung|beschreibung|artikel|leistung|produkt|description|item|text$|position)/i],
];
const ENDE = /zwischensumme|^(gesamt|summe|netto|total|subtotal|rechnungsbetrag|zzgl|zu zahlen|warenwert)|(nettobetrag|nettosumme|gesamtbetrag|gesamtsumme)/i;

function leseTabelle(zeilen: Zeile[]): { positionen: Position[]; ende: number } {
  for (const [start, zeile] of zeilen.entries()) {
    const spalten = zeile.flatMap((z) => {
      const art = SPALTEN.find(([, muster]) => muster.test(z.text))?.[0];
      return art ? [{ ...z, art }] : [];
    });
    const hat = (art: Spalte) => spalten.some((s) => s.art === art);
    if (!hat("netto") || !(hat("menge") || hat("preis"))) continue;

    const positionen: Position[] = [];
    let i = start + 1;
    for (; i < zeilen.length; i++) {
      const aktuelle = zeilen[i]!;
      if (ENDE.test(textVon(aktuelle)) && betraege(textVon(aktuelle)).length > 0) break;
      const p = lesePosition(aktuelle, spalten);
      if (!p) continue;
      // Steht der Text zweizeilig neben den Zahlen, liegt seine erste Zeile knapp darüber
      p.name ??= zeilen[i - 1]!.find((z) => aktuelle[0] && z.y - aktuelle[0].y < z.groesse * 1.1 && z.bis < aktuelle[0].von)?.text ?? null;
      positionen.push(p);
    }
    if (positionen.length > 0) return { positionen, ende: i };
  }
  return { positionen: [], ende: 0 };
}

function lesePosition(zeile: Zeile, spalten: (Zelle & { art: Spalte })[]): Position | null {
  const werte: Partial<Record<Spalte, string>> = {};
  for (const zelle of zeile) {
    const abstand = (s: Zelle) => Math.max(0, s.von - zelle.bis, zelle.von - s.bis) * 1000 +
      Math.min(Math.abs(s.bis - zelle.bis), Math.abs(s.von - zelle.von));
    const istZahl = /^-?[\d.,]+(\s?(€|EUR|%|[A-Za-zäöüÄÖÜ.]{1,8}))?$/.test(zelle.text) || /^€\s?[\d.,]+$/.test(zelle.text);
    // Zahlen gehören unter die nächste Zahlenspalte, Text ist die Bezeichnung
    const passend = spalten.filter((s) => (istZahl ? s.art !== "name" && s.art !== "einheit" : s.art === "einheit"));
    const naechste = passend.sort((a, b) => abstand(a) - abstand(b))[0];
    const einheit = !istZahl && naechste && abstand(naechste) < 1000 && zelle.text.length < 12;
    const art: Spalte = istZahl ? (naechste?.art ?? "name") : einheit ? "einheit" : "name";
    werte[art] = werte[art] ? `${werte[art]} ${zelle.text}` : zelle.text;
  }
  const netto = werte.netto ? zahlAusText(werte.netto) : null;
  if (!netto || !/[.,]\d{2}\D*$/.test(werte.netto!)) return null;
  const hatPos = spalten.some((s) => s.art === "pos");
  const name = (hatPos && !werte.pos ? werte.name?.replace(/^\d{1,3}\.?\s+/, "") : werte.name) ?? null;
  return {
    name,
    // Ohne Mengenspalte gilt die Zeile als ein Stück
    menge: werte.menge ? zahlAusText(werte.menge) : spalten.some((s) => s.art === "menge") ? null : "1",
    einheit: werte.einheit ?? /[A-Za-zäöüÄÖÜ]+\.?$/.exec(werte.menge ?? "")?.[0] ?? null,
    preis: werte.preis ? zahlAusText(werte.preis) : spalten.some((s) => s.art === "preis") ? null : netto,
    basismenge: null,
    nachlass: "0",
    netto,
    kategorie: null,
    satz: werte.satz ? zahlAusText(werte.satz) : null,
  };
}

/* Anschriften */

const LEER: Partei = { name: null, strasse: null, plz: null, ort: null, land: null, ustId: null, steuernummer: null };
const ABSENDERZEILE = /^(.+?)\s*[·•|,–]\s*(.+?\s\d+\s?[a-z]?)\s*[·•|,–]\s*(?:D-)?(\d{5})\s+([^·•|,–]+)/i;

function leseParteien(zeilen: Zeile[]): [Partei, Partei] {
  const bloecke: { partei: Partei; davor: string; danach: string }[] = [];
  let absender: Partei | null = null;

  zeilen.forEach((zeile, i) => zeile.forEach((zelle) => {
    const einzeilig = ABSENDERZEILE.exec(zelle.text);
    if (einzeilig) {
      const [, name, strasse, plz, ort] = einzeilig;
      absender ??= { ...LEER, name: name!.trim(), strasse: strasse!.trim(), plz: plz!, ort: ort!.trim(), land: "DE" };
      return;
    }
    const ort = /^(?:D-)?(\d{5})\s+([A-ZÄÖÜ][^\d]+)$/.exec(zelle.text);
    if (!ort) return;
    const inSpalte = (reihe: Zeile) => reihe.find((z) => Math.abs(z.von - zelle.von) < 4 || Math.abs(z.bis - zelle.bis) < 3);
    // Nach oben, solange die Zeilen dicht aufeinander folgen. Daneben stehende Texte zählen nicht
    const block: string[] = [];
    let letzte = zelle;
    for (const reihe of zeilen.slice(Math.max(0, i - 12), i).reverse()) {
      const z = inSpalte(reihe);
      if (!z) continue;
      if (z.y - letzte.y > letzte.groesse * 2.4 || z.y < letzte.y || ABSENDERZEILE.test(z.text)) break;
      block.push(z.text);
      letzte = z;
    }
    const strasse = block[0] ?? null;
    let oben = 1;
    // Zwischen Name und Straße stehen oft Abteilung oder Ansprechpartner
    while (/^(z\. ?hd|abteilung|frau |herr |c\/o)/i.test(block[oben] ?? "")) oben++;
    const hoeher = block[oben + 1];
    if (hoeher && /\b(gmbh|ag|kg|ug|ohg|gbr|e\.\s?v\.|e\.\s?k\.)/i.test(hoeher) && !/rechnung an|empfänger/i.test(hoeher)) oben++;
    const davor = block.slice(oben + 1).join(" ");
    const danach = zeilen.slice(i + 1, i + 5).map((reihe) => inSpalte(reihe)?.text ?? "").join(" ");
    bloecke.push({ partei: { ...LEER, name: block[oben] ?? null, strasse, plz: ort[1]!, ort: ort[2]!.trim(), land: "DE" }, davor, danach });
  }));

  const gleich = (a: Partei, b: Partei) => a.plz === b.plz && a.strasse === b.strasse;
  const andere = absender ? bloecke.filter((b) => !gleich(b.partei, absender!)) : bloecke;
  const mitKontakt = (b: (typeof bloecke)[number]) => /\btel|mail|www|@|ust-?id|steuer|iban/i.test(b.danach);
  const kaeufer =
    andere.find((b) => /rechnung an|empfänger|kunde|bill to|^an\b/i.test(b.davor)) ??
    // Nur der Verkäufer schreibt Telefon, Mail oder Steuernummer unter seine Anschrift
    (absender ? andere[0] : (andere.some(mitKontakt) && andere.find((b) => !mitKontakt(b))) || andere[1]);
  return [absender ?? andere.find((b) => b !== kaeufer)?.partei ?? { ...LEER }, kaeufer?.partei ?? { ...LEER }];
}

function leseIban(text: string): string | null {
  const deutsch = /\bDE\d{2}(?:\s?\d){18}(?!\d)/.exec(text)?.[0];
  if (deutsch) return deutsch.replace(/\s/g, "");
  let teile = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,3})?\b/.exec(text)?.[0].split(/\s/) ?? [];
  for (; teile.length > 0; teile = teile.slice(0, -1)) if (ibanGueltig(teile.join(""))) return teile.join("");
  return null;
}

/* Summen */

const STEUER = /\b(ust|mwst|umsatzsteuer|mehrwertsteuer|vat)\b/i;

/** Liest eine normale PDF-Rechnung mit Nettopreisen. Was nicht zu finden ist, bleibt leer. */
export function rechnungAusText(zeilen: Zeile[]): Rechnung {
  const text = zeilen.map(textVon).join("\n");
  const { positionen, ende } = leseTabelle(zeilen);
  const summen: Rechnung["summen"] = {
    positionen: null, netto: null, steuer: null, brutto: null, bezahlt: null, rundung: null, faellig: null,
  };
  const steuern: Rechnung["steuern"] = [];
  const anpassungen: Rechnung["anpassungen"] = [];

  for (const zeile of zeilen.slice(ende)) {
    const t = textVon(zeile);
    const alle = betraege(t);
    const wert = alle.at(-1);
    if (!wert) continue;
    const setze = (feld: keyof typeof summen) => { summen[feld] ??= wert; };
    const satz = /(\d{1,2}(?:[.,]\d+)?)\s?%/.exec(t)?.[1];

    if (/skonto|mahn|verzug/i.test(t)) continue;
    if (/anzahlung|bereits (ge|be)zahlt|schon bezahlt/i.test(t)) summen.bezahlt ??= wert.replace("-", "");
    else if (/zu zahlen|zahlbetrag|amount due|offener betrag|fälliger betrag/i.test(t)) setze("faellig");
    else if (/brutto|gesamtbetrag|rechnungsbetrag|endbetrag|gesamtsumme|(summe|gesamt|total).*\b(inkl|incl)/i.test(t) && !/netto/i.test(t)) setze("brutto");
    else if (STEUER.test(t) && satz && !/\b(ohne|exkl)\b/i.test(t)) {
      steuern.push({ kategorie: "S", satz: zahlAusText(satz), basis: alle.length > 1 ? alle[0]! : null, betrag: wert, grund: null });
    } else if (/rabatt|nachlass|abschlag|gutschein/i.test(t)) {
      anpassungen.push({ zuschlag: false, betrag: wert.replace("-", ""), kategorie: "S", satz: null });
    } else if (/versand|porto|fracht|zuschlag/i.test(t)) {
      anpassungen.push({ zuschlag: true, betrag: wert, kategorie: "S", satz: null });
    } else if (/summe (der )?positionen|warenwert/i.test(t)) setze("positionen");
    else if (/netto|zwischensumme|subtotal/i.test(t)) setze(anpassungen.length === 0 && summen.netto ? "positionen" : "netto");
    else if (STEUER.test(t)) setze("steuer");
    else if (/^(summe|gesamt|total)/i.test(t)) setze(steuern.length > 0 || summen.steuer ? "brutto" : "netto");
  }

  if (!summen.netto && !summen.brutto && positionen.length === 0) {
    throw new Lesefehler("In diesem PDF habe ich keine Rechnung mit Positionen und Summen gefunden");
  }

  // Steht die Steuer ohne Prozentsatz da, kommt nur ein üblicher Satz in Frage, der auch passt
  if (steuern.length === 0 && summen.steuer && summen.netto) {
    const anteil = (Number(summen.steuer) / Number(summen.netto)) * 100;
    const satz = ["19", "7"].find((s) => Math.abs(Number(s) - anteil) < 0.5);
    if (satz) steuern.push({ kategorie: "S", satz, basis: null, betrag: summen.steuer, grund: null });
  }

  // Sagt die Rechnung selbst, warum keine Steuer draufsteht?
  const befreit = /§\s?19\s?(abs\.\s?\d\s?)?ustg|kleinunternehmer/i.test(text);
  if (steuern.length === 0 && befreit) {
    summen.netto ??= summen.brutto;
    summen.brutto ??= summen.netto;
    steuern.push({ kategorie: "E", satz: "0", basis: summen.netto, betrag: "0.00", grund: "§ 19 UStG" });
  }

  const zeilensumme = summe(positionen.map((p) => lies(p.netto) ?? 0n));
  if (!summen.netto && summen.brutto && positionen.length > 0 && zeilensumme === lies(summen.brutto)) {
    throw new Lesefehler("Diese Rechnung rechnet mit Bruttopreisen. Bisher prüfe ich nur Rechnungen mit Nettopreisen");
  }

  // Eine normale Rechnung nennt nicht jeden Zwischenwert. Gleiche Werte werden übernommen, nie neu gerechnet
  const einziger = steuern.length === 1 ? steuern[0]! : null;
  if (anpassungen.length === 0) {
    summen.netto ??= summen.positionen;
    summen.positionen ??= summen.netto;
  } else summen.positionen ??= positionen.length > 0 ? xml(zeilensumme) : null;
  if (einziger) {
    einziger.basis ??= summen.netto;
    einziger.betrag ??= summen.steuer;
    summen.steuer ??= einziger.betrag;
  }
  if (steuern.length > 1) {
    summen.steuer ??= xml(summe(steuern.map((s) => lies(s.betrag) ?? 0n)));
    for (const s of steuern) {
      s.basis ??= xml(summe(positionen.filter((p) => lies(p.satz) === lies(s.satz)).map((p) => lies(p.netto) ?? 0n)));
    }
  }
  summen.brutto ??= summen.faellig;
  summen.faellig ??= summen.bezahlt ? null : summen.brutto;
  for (const teil of [...positionen, ...anpassungen]) {
    teil.kategorie = einziger?.kategorie ?? "S";
    teil.satz ??= einziger?.satz ?? null;
  }

  const [verkaeufer, kaeufer] = leseParteien(zeilen);
  verkaeufer.ustId = zeilen.map(textVon).filter((t) => !/\b(ihre|kunden)/i.test(t)).join("\n")
    .match(/\bDE\s?\d{3}\s?\d{3}\s?\d{3}(?![\s\d]*\d)/)?.[0].replace(/\s/g, "") ?? null;
  verkaeufer.steuernummer = wertZu(zeilen, /steuer-?\s?(nummer|nr)|st\.?-?\s?nr/i, /\d{2,3}[\s/]\d{3,4}[\s/]\d{4,5}|\d{10,13}/);

  const datum = tagAusText(wertZu(zeilen, /rechnungsdatum|invoice date/i, new RegExp(DATUM, "i")) ??
    wertZu(zeilen, /(?<![a-zäöü])(datum|date|vom)\b/i, new RegExp(DATUM, "i")) ??
    new RegExp(`,\\s*(?:den\\s*)?(${DATUM})`, "i").exec(text)?.[1] ?? "");
  const [leistungVon, leistungBis] = leseZeitraum(zeilen, datum);

  return {
    format: "PDF",
    kennung: null,
    nummer: wertZu(zeilen, /rechnungs?\s?-?\s?(nummer|nr)\b|belegnummer|invoice\s?(no|number|#)/i, /[A-Z0-9][\w./-]*\d[\w/-]*|\d/i) ??
      /(?:^|\n)\s*(?:rechnung|invoice)\s+(?:nr\.?\s*)?([A-Z0-9][\w/-]*\d[\w/-]*)/i.exec(text)?.[1] ?? null,
    datum,
    waehrung: /€|\bEUR\b/.test(text) ? "EUR" : (/\b(USD|CHF|GBP)\b/.exec(text)?.[0] ?? "EUR"),
    zahlbarBis: tagAusText(wertZu(zeilen, /(zahlbar|fällig)\s?(bis|am)?( zum)?|due date|zahlungsziel/i, new RegExp(DATUM, "i")) ?? ""),
    leistungsdatum: leistungBis ? null : leistungVon,
    leistungVon: leistungBis ? leistungVon : null,
    leistungBis,
    kaeuferreferenz: null,
    iban: leseIban(text),
    verkaeufer,
    kaeufer,
    positionen,
    anpassungen,
    steuern,
    summen,
  };
}

const xml = (wert: bigint) => schreibe(wert).replace(/\./g, "").replace(",", ".");

function leseZeitraum(zeilen: Zeile[], datum: string | null): [string | null, string | null] {
  const name = /(leistungs|liefer|abrechnungs)-?\s?(datum|zeitraum|zeitpunkt|monat)|geliefert am|leistung vom|date of (supply|service)/i;
  const text = zeilen.map(textVon).join("\n");
  if (/(liefer|leistungs)[^\n]{0,30}(entspricht|gleich|=|ist)[^\n]{0,12}rechnungsdatum/i.test(text)) return [datum, null];
  const roh = wertZu(zeilen, name, new RegExp(`(${DATUM})(\\s*(?:-|–|bis)\\s*(${DATUM}))?`, "i"));
  if (roh) {
    const [von, bis] = roh.split(/\s(?:-|–|bis)\s|–/);
    return [tagAusText(von!), bis ? tagAusText(bis) : null];
  }
  const monat = wertZu(zeilen, name, /(Jan|Feb|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez)[a-zä]*\s\d{4}/i);
  if (!monat) return [null, null];
  const nr = MONATE.indexOf(monat.slice(0, 3).toLowerCase()) + 1;
  const jahr = Number(monat.slice(-4));
  const kopf = `${jahr}-${String(nr).padStart(2, "0")}`;
  return [`${kopf}-01`, `${kopf}-${new Date(Date.UTC(jahr, nr, 0)).getUTCDate()}`];
}
