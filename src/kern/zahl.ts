/**
 * Geldbeträge nie mit Kommazahlen rechnen: 0.1 + 0.2 ergibt in JavaScript nicht 0.3.
 * Deshalb liegen alle Werte als ganze Zahl mit acht festen Nachkommastellen vor.
 */
export const EINS = 100_000_000n;
const CENT = 1_000_000n;

/** Liest eine Zahl, wie sie in der XML steht ("1234.56"). */
export function lies(text: string | null | undefined): bigint | null {
  const treffer = /^([+-]?)(\d+)(?:\.(\d{1,8}))?$/.exec((text ?? "").trim());
  if (!treffer) return null;
  const betrag = BigInt(treffer[2]!) * EINS + BigInt((treffer[3] ?? "").padEnd(8, "0"));
  return treffer[1] === "-" ? -betrag : betrag;
}

/** Macht aus einer deutschen Eingabe ("1.234,56") die Schreibweise der XML. */
export function ausEingabe(text: string): string {
  const roh = text.trim().replace(/\s/g, "");
  return roh.includes(",") ? roh.replace(/\./g, "").replace(",", ".") : roh;
}

/** Teilt und rundet kaufmännisch, also ab 5 vom Nullpunkt weg. */
export function teile(zaehler: bigint, nenner: bigint): bigint {
  const negativ = zaehler < 0n !== nenner < 0n;
  const z = zaehler < 0n ? -zaehler : zaehler;
  const n = nenner < 0n ? -nenner : nenner;
  const ergebnis = (z * 2n + n) / (n * 2n);
  return negativ ? -ergebnis : ergebnis;
}

/** Menge mal Preis je Basismenge, auf Cent gerundet. */
export const malPreis = (menge: bigint, preis: bigint, basis: bigint) =>
  teile(menge * preis, basis * CENT) * CENT;

/** Steuerbetrag aus Bemessungsgrundlage und Prozentsatz, auf Cent gerundet. */
export const prozent = (basis: bigint, satz: bigint) =>
  teile(basis * satz, EINS * 100n * CENT) * CENT;

export const summe = (werte: bigint[]) => werte.reduce((a, b) => a + b, 0n);

/** Deutsche Schreibweise mit mindestens zwei Nachkommastellen. */
export function schreibe(wert: bigint, stellen = 2): string {
  const positiv = wert < 0n ? -wert : wert;
  const ganz = (positiv / EINS).toString().replace(/\B(?=(\d{3})+$)/g, ".");
  const rest = (positiv % EINS).toString().padStart(8, "0").replace(/0+$/, "").padEnd(stellen, "0");
  return (wert < 0n ? "-" : "") + ganz + (rest ? `,${rest}` : "");
}

/**
 * Alter Buchhaltertrick: Sind zwei benachbarte Ziffern vertauscht,
 * ist die Differenz immer durch 9 teilbar (54 statt 45 ergibt 9).
 */
export function istZahlendreher(a: bigint, b: bigint): boolean {
  if (a === b) return false;
  const x = (a / CENT).toString();
  const y = (b / CENT).toString();
  if (x.length !== y.length) return false;
  const anders = [...x].flatMap((ziffer, i) => (ziffer === y[i] ? [] : [i]));
  const [i, j] = anders;
  return anders.length === 2 && j! - i! === 1 && x[i!] === y[j!] && x[j!] === y[i!];
}
