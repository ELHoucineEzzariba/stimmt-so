import { describe, expect, it } from "vitest";
import buerobedarf from "../beispiele/buerobedarf.xml?raw";
import seminar from "../beispiele/seminar.xml?raw";
import telefon from "../beispiele/telefon.xml?raw";
import { alsCsv, bucheEin, schlageKontoVor } from "./buchen";
import { Lesefehler, leseRechnung } from "./lesen";
import { ibanGueltig, pruefe } from "./pruefen";
import { ausEingabe, istZahlendreher, lies, malPreis, prozent, schreibe } from "./zahl";

const z = (text: string) => lies(text)!;
const fehler = (xml: string) => pruefe(leseRechnung(xml)).filter((e) => e.status !== "ok").map((e) => e.id);

describe("Rechnen mit Geld", () => {
  it("rechnet genau, wo Kommazahlen danebenliegen", () => {
    expect(0.1 + 0.2 === 0.3).toBe(false);
    expect(z("0.1") + z("0.2")).toBe(z("0.3"));
    expect(1.005 * 100).not.toBe(100.5);
    expect(schreibe(malPreis(z("1"), z("1.005"), z("1")))).toBe("1,01");
  });
  it("rundet kaufmännisch, auch bei Minusbeträgen", () => {
    expect(schreibe(prozent(z("207.30"), z("19")))).toBe("39,39");
    expect(schreibe(malPreis(z("-1"), z("1.005"), z("1")))).toBe("-1,01");
  });
  it("beachtet Preise je 100 Stück", () => {
    expect(schreibe(malPreis(z("250"), z("4.20"), z("100")))).toBe("10,50");
  });
  it("liest und schreibt deutsche Beträge", () => {
    expect(ausEingabe("1.234,56")).toBe("1234.56");
    expect(schreibe(z("1234567.8"))).toBe("1.234.567,80");
    expect(lies("12,5")).toBeNull();
    expect(lies("abc")).toBeNull();
  });
  it("erkennt nur echte Zahlendreher", () => {
    expect(istZahlendreher(z("49.30"), z("49.03"))).toBe(true);
    expect(istZahlendreher(z("49.12"), z("49.03"))).toBe(false); // Differenz 9 Cent, aber kein Dreher
  });
});

describe("Prüfung", () => {
  it("lässt eine richtige Rechnung durch", () => expect(fehler(buerobedarf)).toEqual([]));
  it("findet den Zahlendreher in der Umsatzsteuer, ohne Folgefehler zu melden", () => {
    expect(fehler(telefon)).toEqual(["steuer-0"]);
    expect(pruefe(leseRechnung(telefon)).find((e) => e.id === "steuer-0")).toMatchObject({
      wert: "49,30", erwartet: "49,03", text: "Differenz 0,27, vermutlich ein Zahlendreher",
    });
  });
  it("findet fehlende Pflichtangaben", () => expect(fehler(seminar)).toEqual(["steuernummer", "zeitpunkt"]));

  it.each([
    ["Positionsbetrag", (x: string) => x.replace(">42.90<", ">43.90<"), ["position-0", "summe-positionen", "netto", "basis-0"]],
    ["Bruttobetrag", (x: string) => x.replaceAll(">246.69<", ">246.70<"), ["brutto"]],
    ["Zahlbetrag", (x: string) => x.replace(/(<cbc:PayableAmount[^>]*>)246.69/, "$1264.69"), ["faellig"]],
    ["Rechnungsnummer fehlt", (x: string) => x.replace("LB-2026-0418", ""), ["nummer"]],
    ["IBAN vertippt", (x: string) => x.replace("DE8937", "DE8973"), ["iban"]],
    ["Käuferreferenz fehlt", (x: string) => x.replace("WR-2026-77", ""), ["referenz"]],
    ["Steuersatz 16 %", (x: string) => x.replaceAll("<cbc:Percent>19<", "<cbc:Percent>16<"), ["steuer-0", "satz"]],
  ])("meldet: %s", (_name, aendere, erwartet) => expect(fehler(aendere(buerobedarf))).toEqual(erwartet));

  it("rechnet Rabatt und Anzahlung mit", () => {
    const r = leseRechnung(buerobedarf);
    r.anpassungen = [{ zuschlag: false, betrag: "7.30", kategorie: "S", satz: "19.00" }];
    r.steuern[0] = { ...r.steuern[0]!, basis: "200.00", betrag: "38.00" };
    r.summen = { ...r.summen, netto: "200.00", steuer: "38.00", brutto: "238.00", bezahlt: "100.00", faellig: "138.00" };
    expect(pruefe(r).filter((e) => e.status !== "ok")).toEqual([]);
  });
  it("prüft die IBAN", () => {
    expect(ibanGueltig("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(ibanGueltig("DE88 3704 0044 0532 0130 00")).toBe(false);
  });
});

describe("Einlesen", () => {
  it("versteht beide Formate", () => {
    expect(leseRechnung(buerobedarf)).toMatchObject({ format: "UBL", nummer: "LB-2026-0418", leistungsdatum: "2026-12-11" });
    expect(leseRechnung(telefon)).toMatchObject({ format: "CII", datum: "2026-12-21", leistungVon: "2026-12-01" });
  });
  it.each(["kein xml", "<a/>", "<CreditNote/>"])("weist %s mit einer Erklärung ab", (xml) =>
    expect(() => leseRechnung(xml)).toThrow(Lesefehler));
});

describe("Buchung", () => {
  it("ist im Soll und Haben gleich", () => {
    const satz = bucheEin(leseRechnung(buerobedarf), []);
    expect(satz.ausgeglichen).toBe(true);
    expect(satz.soll.map((b) => [b.konto, schreibe(b.betrag)])).toEqual([["4910", "6,90"], ["4930", "200,40"], ["1576", "39,39"]]);
  });
  it("trennt Vorsteuer nach Satz", () => {
    expect(bucheEin(leseRechnung(seminar), []).soll.map((b) => b.konto)).toEqual(["4210", "4940", "1571", "1576"]);
  });
  it("gibt zu, wenn es kein Konto kennt", () => expect(schlageKontoVor("Blumen")).toEqual({ konto: "4980", sicher: false }));
  it("entschärft Formeln im CSV", () => {
    const r = leseRechnung(buerobedarf);
    r.verkaeufer.name = "=1+1";
    expect(alsCsv(r, bucheEin(r, []))).toContain(`"'=1+1"`);
  });
});
