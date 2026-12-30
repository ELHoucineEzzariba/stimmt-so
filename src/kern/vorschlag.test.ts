import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import telefon from "../beispiele/telefon.xml?raw";
import { korrigiere } from "./korrigieren";
import { leseRechnung } from "./lesen";
import type { Rechnung } from "./rechnung";
import { alsPdf, dateiname, nachricht } from "./vorschlag";

async function texte(r: Rechnung, offen: string[] = []) {
  const { rechnung, aenderungen } = korrigiere(r);
  const pdf = await pdfjs.getDocument({ data: Uint8Array.from(await alsPdf(rechnung, aenderungen, offen)), verbosity: 0 }).promise;
  const stuecke: { str: string; transform: number[]; width: number }[] = [];
  for (let n = 1; n <= pdf.numPages; n++) stuecke.push(...((await (await pdf.getPage(n)).getTextContent()).items as typeof stuecke));
  return { seiten: pdf.numPages, stuecke, text: stuecke.map((s) => s.str).join(" ") };
}

describe("Korrekturvorschlag", () => {
  it("nennt neue und alte Beträge und gibt sich nicht als Rechnung aus", async () => {
    const { text, seiten } = await texte(leseRechnung(telefon), ["Zeitpunkt der Leistung"]);
    expect(seiten).toBe(1);
    for (const teil of ["Das ist keine Rechnung", "NK-88213", "307,08", "49,30", "49,03", "Was noch fehlt", "Zeitpunkt der Leistung"]) {
      expect(text).toContain(teil);
    }
  });
  it("hält lange Namen, fremde Zeichen und viele Positionen aus", async () => {
    const r = leseRechnung(telefon);
    r.verkaeufer = { ...r.verkaeufer, name: "Şahin & Łódź 東京 GmbH" };
    r.positionen = Array.from({ length: 70 }, (_, i) => ({ ...r.positionen[0]!, name: i % 2 ? "x".repeat(150) : "Sehr lange Bezeichnung ".repeat(8) }));
    const { stuecke, seiten, text } = await texte(r);
    expect(seiten).toBeGreaterThan(2);
    expect(text).toContain("Sahin");
    for (const s of stuecke) {
      expect(s.transform[4]! + s.width).toBeLessThan(541);
      expect(s.transform[5]!).toBeGreaterThan(28);
    }
  });
  it("macht aus der Rechnungsnummer einen sicheren Dateinamen", () => {
    expect(dateiname({ ...leseRechnung(telefon), nummer: "../4711/26" })).toBe("korrekturvorschlag--4711-26.pdf");
  });
  it("schreibt eine Nachricht an den Verkäufer", () => {
    const { rechnung, aenderungen } = korrigiere(leseRechnung(telefon));
    expect(nachricht(rechnung, aenderungen, [])).toContain("19 % Umsatzsteuer: 49,30, richtig wäre 49,03");
  });
});
