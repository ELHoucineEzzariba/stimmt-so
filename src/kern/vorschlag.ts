import { PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";
import type { Aenderung } from "./korrigieren";
import type { Partei, Rechnung } from "./rechnung";
import { lies, schreibe } from "./zahl";

const BREITE = 595;
const HOEHE = 842;
const RAND = 56;
const RECHTS = BREITE - RAND;
const TINTE = rgb(0.08, 0.07, 0.06);
const GRAU = rgb(0.37, 0.35, 0.33);
const GRUEN = rgb(0.7, 0.92, 0.79);

export const dateiname = (r: Rechnung) =>
  `korrekturvorschlag-${(r.nummer ?? "rechnung").replace(/[^\w-]+/g, "-")}.pdf`;

const tag = (iso: string | null) => iso?.replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, "$3.$2.$1") ?? null;
const zahl = (text: string | null, stellen = 2) => {
  const wert = lies(text);
  return wert === null ? (text ?? "fehlt") : schreibe(wert, stellen);
};

/** Kurzer Text für die Nachricht an den Verkäufer. */
export function nachricht(r: Rechnung, aenderungen: Aenderung[], offen: string[]): string {
  return [
    `Guten Tag,\n\nin der Rechnung ${r.nummer ?? "ohne Nummer"}${r.datum ? ` vom ${tag(r.datum)}` : ""} stimmen einige Beträge nicht:`,
    aenderungen.map((a) => `${a.titel}: ${a.alt}, richtig wäre ${a.neu}`).join("\n"),
    ...(offen.length > 0 ? [`Außerdem fehlt:\n${offen.join("\n")}`] : []),
    "Bitte schicken Sie mir eine berichtigte Rechnung.",
  ].join("\n\n");
}

/**
 * Baut den Korrekturvorschlag als PDF. Er nennt sich bewusst nicht Rechnung:
 * Berichtigen darf eine Rechnung nur, wer sie ausgestellt hat.
 */
export async function alsPdf(r: Rechnung, aenderungen: Aenderung[], offen: string[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Korrekturvorschlag zur Rechnung ${r.nummer ?? ""}`.trim());
  pdf.setLanguage("de-DE");
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const fett = await pdf.embedFont(StandardFonts.HelveticaBold);
  const zeichen = new Set(normal.getCharacterSet());
  const geaendert = new Set(aenderungen.map((a) => a.feld));

  let seite = pdf.addPage([BREITE, HOEHE]);
  let y = HOEHE - RAND;

  /** Die Schrift kennt nur westeuropäische Zeichen. Andere verlieren ihren Akzent, sonst steht ein Fragezeichen. */
  const sauber = (text: string) => [...text.replace(/\s+/g, " ").normalize("NFC")].map((z) => {
    if (zeichen.has(z.codePointAt(0)!)) return z;
    const grund = z.normalize("NFD")[0]!;
    return zeichen.has(grund.codePointAt(0)!) ? grund : "?";
  }).join("");

  function schreib(text: string, x: number, { schrift = normal, groesse = 10, farbe = TINTE, rechts = false, feld = "" } = {}) {
    const s = sauber(text);
    const breite = schrift.widthOfTextAtSize(s, groesse);
    const von = rechts ? x - breite : x;
    if (geaendert.has(feld)) seite.drawRectangle({ x: von - 4, y: y - 4, width: breite + 8, height: groesse + 6, color: GRUEN });
    seite.drawText(s, { x: von, y, size: groesse, font: schrift, color: farbe });
  }
  function umbruch(text: string, breite: number, schrift: PDFFont = normal, groesse = 10): string[] {
    const zeilen = [""];
    for (const wort of sauber(text).split(" ")) {
      const passt = (t: string) => schrift.widthOfTextAtSize(t, groesse) <= breite;
      const zusammen = `${zeilen.at(-1)} ${wort}`.trim();
      if (passt(zusammen)) { zeilen[zeilen.length - 1] = zusammen; continue; }
      if (zeilen.at(-1)) zeilen.push("");
      // Auch ein einzelnes überlanges Wort muss in die Spalte passen
      for (const z of wort) {
        if (!passt(zeilen.at(-1)! + z)) zeilen.push("");
        zeilen[zeilen.length - 1] += z;
      }
    }
    return zeilen;
  }
  const linie = (dicke = 0.5) => seite.drawLine({ start: { x: RAND, y }, end: { x: RECHTS, y }, thickness: dicke, color: TINTE });
  function platz(hoehe: number) {
    if (y - hoehe > RAND) return;
    seite = pdf.addPage([BREITE, HOEHE]);
    y = HOEHE - RAND;
  }
  function absatz(text: string, farbe = TINTE) {
    for (const zeile of umbruch(text, RECHTS - RAND)) {
      platz(14);
      schreib(zeile, RAND, { farbe });
      y -= 14;
    }
  }
  function ueberschrift(text: string) {
    platz(60);
    y -= 26;
    schreib(text, RAND, { schrift: fett, groesse: 13 });
    y -= 20;
  }

  y -= 14;
  schreib("Korrekturvorschlag", RAND, { schrift: fett, groesse: 26 });
  y -= 22;
  absatz(`zur Rechnung ${r.nummer ?? "ohne Nummer"}${r.datum ? ` vom ${tag(r.datum)}` : ""}`);
  absatz("Das ist keine Rechnung. Berichtigen darf sie nur der Verkäufer.", GRAU);
  y -= 18;

  const spalte = (titel: string, p: Partei) => [titel, p.name, p.strasse, [p.plz, p.ort].filter(Boolean).join(" ")]
    .filter((t): t is string => !!t).flatMap((t, i) => umbruch(t, 220, i === 1 ? fett : normal).map((text) => ({ text, i })));
  const links = spalte("Verkäufer", r.verkaeufer);
  const rechte = spalte("Käufer", r.kaeufer);
  for (let i = 0; i < Math.max(links.length, rechte.length); i++) {
    for (const [x, z] of [[RAND, links[i]], [310, rechte[i]]] as const) {
      if (z) schreib(z.text, x, { schrift: z.i === 1 ? fett : normal, farbe: z.i === 0 ? GRAU : TINTE });
    }
    y -= 14;
  }
  y -= 24;

  const [MENGE, PREIS] = [370, 455];
  const kopf = { farbe: GRAU };
  schreib("Position", RAND, kopf);
  schreib("Menge", MENGE, { ...kopf, rechts: true });
  schreib("Preis", PREIS, { ...kopf, rechts: true });
  schreib("Netto", RECHTS, { ...kopf, rechts: true });
  y -= 8;
  linie(1);
  r.positionen.forEach((p, i) => {
    const name = umbruch(p.name ?? "Bezeichnung fehlt", 230);
    platz(name.length * 13 + 14);
    y -= 16;
    schreib(zahl(p.menge, 0), MENGE, { rechts: true });
    schreib(zahl(p.preis), PREIS, { rechts: true });
    schreib(zahl(p.netto), RECHTS, { rechts: true, feld: `pos.${i}.netto` });
    name.forEach((zeile, n) => {
      if (n > 0) y -= 13;
      schreib(zeile, RAND);
    });
    y -= 8;
    linie();
  });

  y -= 6;
  const betrag = (titel: string, wert: string, feld = "", schrift = normal) => {
    platz(18);
    y -= 17;
    schreib(titel, 310, { schrift });
    schreib(wert, RECHTS, { rechts: true, feld, schrift });
  };
  for (const a of r.anpassungen) betrag(a.zuschlag ? "Zuschlag" : "Abschlag", `${a.zuschlag ? "" : "-"}${zahl(a.betrag)}`);
  betrag("Netto", zahl(r.summen.netto), "summen.netto");
  r.steuern.forEach((s, i) => betrag(`${zahl(s.satz, 0)} % Umsatzsteuer auf ${zahl(s.basis)}`, zahl(s.betrag), `steuer.${i}.betrag`));
  betrag("Brutto", zahl(r.summen.brutto), "summen.brutto", fett);
  if (r.summen.bezahlt) betrag("Schon bezahlt", `-${zahl(r.summen.bezahlt)}`);
  betrag(`Zu zahlen, ${r.waehrung ?? "EUR"}`, zahl(r.summen.faellig), "summen.faellig");
  y -= 10;

  ueberschrift("Was sich geändert hat");
  for (const a of aenderungen) {
    platz(18);
    schreib(a.titel, RAND);
    schreib(a.alt, PREIS, { rechts: true, farbe: GRAU });
    schreib(a.neu, RECHTS, { rechts: true, schrift: fett });
    y -= 16;
  }
  if (offen.length > 0) {
    ueberschrift("Was noch fehlt");
    offen.forEach((o) => absatz(o));
  }

  const seiten = pdf.getPages();
  seiten.forEach((s, i) => s.drawText(`Erstellt mit Stimmt so, Seite ${i + 1} von ${seiten.length}`, { x: RAND, y: 30, size: 8, font: normal, color: GRAU }));
  return pdf.save();
}
