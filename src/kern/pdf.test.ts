import { PDFDocument } from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import handwerk from "../beispiele/handwerk.pdf?inline";
import telefon from "../beispiele/telefon.xml?raw";
import { zahlAusText } from "./ausText";
import { bucheEin } from "./buchen";
import { korrigiere } from "./korrigieren";
import { leseRechnung } from "./lesen";
import { lesePdf } from "./pdf";
import brief from "./proben/brief.pdf?inline";
import tabelle from "./proben/tabelle.pdf?inline";
import klein from "./proben/klein.pdf?inline";
import scan from "./proben/scan.pdf?inline";
import zweispaltig from "./proben/zweispaltig.pdf?inline";
import { pruefe } from "./pruefen";
import type { Rechnung } from "./rechnung";

const bytes = (url: string) => Uint8Array.from(atob(url.split(",")[1]!), (z) => z.charCodeAt(0));
const lese = (daten: Uint8Array) => lesePdf(daten, pdfjs as unknown as Parameters<typeof lesePdf>[1]);
const fehler = (r: Rechnung) => pruefe(r).filter((e) => e.status !== "ok").map((e) => e.id);

describe("PDF lesen", () => {
  it("nimmt die eingebettete E-Rechnung aus einem ZUGFeRD-PDF", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText("Sichtbar steht hier etwas anderes");
    await pdf.attach(Uint8Array.from(new TextEncoder().encode(telefon)), "factur-x.xml", { mimeType: "text/xml" });
    expect(await lese(await pdf.save())).toEqual(leseRechnung(telefon));
  });

  it("liest eine normale Rechnung aus dem Text und findet den Rechenfehler", async () => {
    const r = await lese(bytes(handwerk));
    expect(r).toMatchObject({
      format: "PDF", nummer: "MF-2026-231", datum: "2026-12-15", zahlbarBis: "2027-01-05",
      leistungVon: "2026-12-07", leistungBis: "2026-12-11", iban: "DE89370400440532013000",
      verkaeufer: { name: "Malerbetrieb Farbenfroh", strasse: "Musterallee 8", plz: "53111", ort: "Bonn", ustId: "DE123456789" },
      kaeufer: { name: "Werkstatt Rheinufer GmbH", strasse: "Beispielweg 12", plz: "50667", ort: "Köln" },
      summen: { netto: "1357.40", steuer: "257.91", brutto: "1615.31" },
    });
    expect(r.positionen.map((p) => [p.name, p.menge, p.einheit, p.preis, p.netto])).toEqual([
      ["Wände streichen, zwei Anstriche", "86.5", "m²", "9.80", "874.70"],
      ["Abdecken und Abkleben", "6", "Std.", "48.00", "288.00"],
      ["Wandfarbe weiß, 12,5 l", "3", "Eimer", "64.90", "194.70"],
    ]);
    expect(fehler(r)).toEqual(["position-0"]);
  });

  it("kommt mit zwei Steuersätzen, Skonto und anderem Aufbau zurecht", async () => {
    const r = await lese(bytes(zweispaltig));
    expect(r).toMatchObject({
      nummer: "4711/26", datum: "2026-12-03", leistungsdatum: "2026-12-03",
      verkaeufer: { name: "Papier Winter e. K.", strasse: "Lagerstraße 4a", steuernummer: "218/5555/1234" },
      kaeufer: { name: "Verein Sonnenhof e. V.", ort: "Sankt Augustin" },
    });
    expect(r.positionen.map((p) => p.menge)).toEqual(["10", "1", "1200"]);
    expect(fehler(r)).toEqual([]);
    expect(bucheEin(r, []).ausgeglichen).toBe(true);
  });

  it("findet Werte unter ihrer Überschrift und trennt Käufer und Verkäufer", async () => {
    const r = await lese(bytes(tabelle));
    expect(r).toMatchObject({
      nummer: "R-778", datum: "2026-12-02", verkaeufer: { name: "IT Beispiel UG" }, kaeufer: { name: "Muster AG", strasse: "Allee 9" },
    });
    expect(r.positionen.map((p) => p.name)).toEqual(["Wartung Server", "Lizenz"]);
    expect(fehler(r)).toEqual(["steuernummer", "zeitpunkt", "brutto"]);
  });

  it("versteht eine Rechnung ohne Umsatzsteuer", async () => {
    const r = await lese(bytes(klein));
    expect(r).toMatchObject({ nummer: "2026-08", datum: "2026-12-01", leistungsdatum: "2026-11-28", kaeufer: { name: "Café Morgenrot" } });
    expect(r.verkaeufer.plz).toBe("50733");
    expect(fehler(r)).toEqual([]);
  });

  it.each([
    ["ein Brief", () => bytes(brief), "keine Rechnung"],
    ["ein Bild ohne Text", () => bytes(scan), "Scan"],
    ["eine kaputte Datei", () => new TextEncoder().encode("%PDF-kaputt"), "kein lesbares PDF"],
  ])("erklärt, warum %s nicht geht", (_name, daten, grund) => expect(lese(daten())).rejects.toThrow(grund));

  it.each([["1.234,56", "1234.56"], ["1,234.56", "1234.56"], ["49.03", "49.03"], ["1.200 Stk.", "1200"], ["-5,00 €", "-5.00"], ["abc", null]])(
    "liest %s", (text, zahl) => expect(zahlAusText(text)).toBe(zahl));
});

describe("Automatisch korrigieren", () => {
  it("rechnet nach der falschen Steuer auch alles Folgende neu", () => {
    const { rechnung, aenderungen } = korrigiere(leseRechnung(telefon));
    expect(aenderungen.map((a) => [a.feld, a.alt, a.neu])).toEqual([
      ["steuer.0.betrag", "49,30", "49,03"], ["summen.steuer", "49,30", "49,03"],
      ["summen.brutto", "307,35", "307,08"], ["summen.faellig", "307,35", "307,08"],
    ]);
    expect(fehler(rechnung)).toEqual([]);
  });
  it("korrigiert eine Position bis zum Zahlbetrag", async () => {
    const vorher = await lese(bytes(handwerk));
    const { rechnung } = korrigiere(vorher);
    expect(rechnung.summen).toMatchObject({ netto: "1330.40", steuer: "252.78", brutto: "1583.18", faellig: "1583.18" });
    expect(fehler(rechnung)).toEqual([]);
    expect(vorher.summen.netto).toBe("1357.40");
  });
  it("erfindet keine fehlenden Angaben", () => {
    const r = leseRechnung(telefon);
    r.verkaeufer = { ...r.verkaeufer, ustId: null, steuernummer: null };
    r.positionen = r.positionen.map((p, i) => (i === 0 ? { ...p, preis: null } : p));
    expect(fehler(korrigiere(r).rechnung)).toEqual(["steuernummer", "position-0"]);
  });
  it("lässt eine richtige Rechnung in Ruhe", () => {
    const richtig = korrigiere(leseRechnung(telefon)).rechnung;
    expect(korrigiere(richtig)).toEqual({ rechnung: richtig, aenderungen: [] });
  });
});
