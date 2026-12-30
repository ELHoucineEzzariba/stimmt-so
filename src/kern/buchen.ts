import type { Rechnung } from "./rechnung";
import { lies, schreibe, summe } from "./zahl";

/** Kleiner Ausschnitt aus dem Kontenrahmen SKR03. */
export const KONTEN: Record<string, string> = {
  "3400": "Wareneingang",
  "4210": "Miete",
  "4910": "Porto",
  "4920": "Telefon",
  "4930": "Bürobedarf",
  "4940": "Zeitschriften, Bücher",
  "4980": "Betriebsbedarf",
};

const REGELN: [RegExp, string][] = [
  [/miete/i, "4210"],
  [/porto|versand|paket|brief/i, "4910"],
  [/telefon|mobilfunk|internet/i, "4920"],
  [/papier|toner|ordner|stift|büro/i, "4930"],
  [/buch|zeitschrift/i, "4940"],
];

/** Feste Stichwörter statt KI: So ist jeder Vorschlag nachvollziehbar. */
export function schlageKontoVor(bezeichnung: string | null): { konto: string; sicher: boolean } {
  const treffer = REGELN.find(([muster]) => muster.test(bezeichnung ?? ""));
  return treffer ? { konto: treffer[1], sicher: true } : { konto: "4980", sicher: false };
}

export type Buchung = { konto: string; name: string; betrag: bigint };
export type Buchungssatz = { soll: Buchung[]; haben: Buchung[]; ausgeglichen: boolean };

const VORSTEUER: Record<string, string> = { "19": "1576", "7": "1571" };

/** Aufwand und Vorsteuer im Soll, die Verbindlichkeit gegenüber dem Lieferanten im Haben. */
export function bucheEin(r: Rechnung, konten: string[]): Buchungssatz {
  const aufwand = new Map<string, bigint>();
  r.positionen.forEach((p, i) => {
    const konto = konten[i] ?? schlageKontoVor(p.name).konto;
    aufwand.set(konto, (aufwand.get(konto) ?? 0n) + (lies(p.netto) ?? 0n));
  });
  const soll: Buchung[] = [...aufwand]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([konto, betrag]) => ({ konto, name: KONTEN[konto] ?? "Konto", betrag }));

  for (const zeile of r.steuern) {
    const betrag = lies(zeile.betrag) ?? 0n;
    if (betrag === 0n) continue;
    const satz = schreibe(lies(zeile.satz) ?? 0n, 0);
    soll.push({ konto: VORSTEUER[satz] ?? "1570", name: `Vorsteuer ${satz} %`, betrag });
  }
  const haben: Buchung[] = [{ konto: "1600", name: "Verbindlichkeiten", betrag: lies(r.summen.brutto) ?? 0n }];
  return { soll, haben, ausgeglichen: summe(soll.map((b) => b.betrag)) === haben[0]!.betrag };
}

/** Felder, die mit =, +, - oder @ beginnen, würde Excel als Formel ausführen. */
const zelle = (text: string) => `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;

export function alsCsv(r: Rechnung, satz: Buchungssatz): string {
  const zeilen = [
    ...satz.soll.map((b) => ["Soll", b] as const),
    ...satz.haben.map((b) => ["Haben", b] as const),
  ].map(([seite, b]) =>
    [zelle(r.datum ?? ""), zelle(r.nummer ?? ""), zelle(r.verkaeufer.name ?? ""), seite, b.konto, zelle(b.name),
      schreibe(b.betrag).replace(/\./g, "")].join(";"),
  );
  return ["Datum;Rechnung;Lieferant;Seite;Konto;Bezeichnung;Betrag", ...zeilen].join("\r\n");
}
