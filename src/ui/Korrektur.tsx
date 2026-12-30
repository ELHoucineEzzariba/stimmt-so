import type { Aenderung } from "../kern/korrigieren";

type Props = {
  /** Was die Korrektur ändern würde, oder schon geändert hat. */
  aenderungen: Aenderung[];
  erledigt: boolean;
  /** Fehler, die sich nicht ausrechnen lassen, zum Beispiel eine fehlende Steuernummer. */
  offen: number;
  onKorrigiere: () => void;
  onZurueck: () => void;
};

export function Korrektur({ aenderungen, erledigt, offen, onKorrigiere, onZurueck }: Props) {
  const rest = "Fehlende Angaben kann nur der Verkäufer ergänzen";
  if (!erledigt) {
    return (
      <section className="korrektur" aria-label="Korrektur">
        {aenderungen.length > 0 && <button type="button" className="knopf" onClick={onKorrigiere}>Automatisch korrigieren</button>}
        <p>
          {aenderungen.length > 0 && "Rechnet die falschen Beträge aus Menge, Preis und Steuersatz neu aus. "}
          {offen > 0 && `${rest}${aenderungen.length > 0 ? "" : ", hier hilft kein Nachrechnen"}`}
        </p>
      </section>
    );
  }
  return (
    <section className="korrektur" aria-label="Korrektur">
      <ul>
        {aenderungen.map((a) => (
          <li key={a.feld}>
            <span>{a.titel}</span>
            <span className="wert"><del>{a.alt}</del> <ins>{a.neu}</ins></span>
          </li>
        ))}
      </ul>
      <div>
        <p>
          So müsste die Rechnung aussehen. Berichtigen darf sie nur der Verkäufer, also bitte ihn um eine neue.
          {offen > 0 && ` ${rest}.`}
        </p>
        <button type="button" className="knopf" onClick={onZurueck}>Korrektur zurücknehmen</button>
      </div>
    </section>
  );
}
