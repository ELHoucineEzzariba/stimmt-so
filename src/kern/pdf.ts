import { rechnungAusText, type Zeile } from "./ausText";
import { Lesefehler, leseRechnung } from "./lesen";
import type { Rechnung } from "./rechnung";

type Pdfjs = typeof import("pdfjs-dist");
type Textstueck = { str: string; transform: number[]; width: number; height: number };

const MAX_SEITEN = 20;

/** ZUGFeRD und Factur-X legen die XML-Rechnung als Anhang in das PDF. */
const ANHANG = /^(factur-x|zugferd-invoice|xrechnung)\.xml$/i;

export async function lesePdf(daten: Uint8Array, pdfjs: Pdfjs): Promise<Rechnung> {
  const auftrag = pdfjs.getDocument({ data: daten, verbosity: 0 });
  try {
    const pdf = await auftrag.promise.catch((e: { name?: string }) => {
      throw new Lesefehler(
        e?.name === "PasswordException" ? "Das PDF ist mit einem Passwort geschützt" : "Die Datei ist kein lesbares PDF",
      );
    });

    const anhaenge = [...((await pdf.getAttachments()) ?? [])];
    const xml = anhaenge.find(([, a]) => ANHANG.test(a.filename)) ?? anhaenge.find(([, a]) => /\.xml$/i.test(a.filename));
    if (xml) return leseRechnung(new TextDecoder().decode(await pdf.getAttachmentContent(xml[0]) as Uint8Array));

    if (pdf.numPages > MAX_SEITEN) throw new Lesefehler(`Das PDF hat mehr als ${MAX_SEITEN} Seiten`);
    const zeilen: Zeile[] = [];
    for (let nr = 1; nr <= pdf.numPages; nr++) {
      const inhalt = await (await pdf.getPage(nr)).getTextContent();
      zeilen.push(...inZeilen(inhalt.items.filter((i) => "str" in i) as Textstueck[]));
    }
    if (zeilen.length === 0) {
      throw new Lesefehler("Das PDF ist ein Bild ohne Text, zum Beispiel ein Scan. Solche Dateien kann ich nicht lesen");
    }
    return rechnungAusText(zeilen);
  } finally {
    void auftrag.destroy();
  }
}

/** Ein PDF kennt nur Textstücke mit Koordinaten. Hier werden daraus wieder Zeilen und Spalten. */
export function inZeilen(stuecke: Textstueck[]): Zeile[] {
  const reihen: { y: number; stuecke: Textstueck[] }[] = [];
  for (const s of stuecke.filter((s) => s.str.trim())) {
    const y = s.transform[5]!;
    const reihe = reihen.find((r) => Math.abs(r.y - y) < Math.max(s.height, 6) * 0.4);
    if (reihe) reihe.stuecke.push(s);
    else reihen.push({ y, stuecke: [s] });
  }
  return reihen
    .sort((a, b) => b.y - a.y)
    .map(({ stuecke: teile }) => {
      const zeile: Zeile = [];
      for (const s of teile.sort((a, b) => a.transform[4]! - b.transform[4]!)) {
        const von = s.transform[4]!;
        const groesse = Math.max(s.height, 6);
        const letzte = zeile.at(-1);
        const luecke = letzte ? von - letzte.bis : Infinity;
        if (letzte && luecke < groesse * 0.7) {
          letzte.text += (luecke > groesse * 0.12 && !letzte.text.endsWith(" ") ? " " : "") + s.str;
          letzte.bis = von + s.width;
        } else zeile.push({ text: s.str, von, bis: von + s.width, y: s.transform[5]!, groesse });
      }
      return zeile.map((z) => ({ ...z, text: z.text.replace(/\s+/g, " ").trim() }));
    });
}
