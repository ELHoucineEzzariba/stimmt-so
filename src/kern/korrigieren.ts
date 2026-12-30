import { pruefe } from "./pruefen";
import type { Rechnung } from "./rechnung";
import { ausEingabe } from "./zahl";

export type Aenderung = { feld: string; titel: string; alt: string; neu: string };

/** Schreibt einen Wert in ein Feld wie "pos.0.netto", "steuer.1.betrag" oder "summen.brutto". */
export function setze(r: Rechnung, feld: string, wert: string): Rechnung {
  const [bereich, a, b] = feld.split(".");
  if (bereich === "summen") return { ...r, summen: { ...r.summen, [a!]: wert } };
  if (bereich === "pos") return { ...r, positionen: r.positionen.map((p, i) => (i === Number(a) ? { ...p, [b!]: wert } : p)) };
  return { ...r, steuern: r.steuern.map((s, i) => (i === Number(a) ? { ...s, [b!]: wert } : s)) };
}

/**
 * Rechnet falsche Beträge neu aus. Menge, Preis und Steuersatz gelten dabei als richtig.
 * Es wird immer nur der erste Fehler behoben und dann neu geprüft, denn jede Zahl
 * verändert die Rechnungen danach. Fehlende Angaben werden nie erfunden.
 */
export function korrigiere(start: Rechnung): { rechnung: Rechnung; aenderungen: Aenderung[] } {
  let rechnung = start;
  const aenderungen: Aenderung[] = [];
  const erledigt = new Set<string>();
  for (;;) {
    const fehler = pruefe(rechnung).find((e) => e.status === "fehler" && e.erwartet && !erledigt.has(e.id));
    if (!fehler) return { rechnung, aenderungen };
    erledigt.add(fehler.id);
    rechnung = setze(rechnung, fehler.felder[0]!, ausEingabe(fehler.erwartet!));
    aenderungen.push({ feld: fehler.felder[0]!, titel: fehler.titel, alt: fehler.wert, neu: fehler.erwartet! });
  }
}
