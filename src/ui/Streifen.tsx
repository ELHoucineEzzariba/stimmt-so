import { motion } from "motion/react";
import type { Ergebnis, Gruppe } from "../kern/pruefen";

const GRUPPEN: Gruppe[] = ["Pflichtangaben", "Rechenprobe", "Hinweise"];

type Props = { ergebnisse: Ergebnis[]; sichtbar: number; onMarkiere: (felder: string[]) => void };

/** Papierstreifen wie aus einem druckenden Tischrechner: Fehler in Rot. */
export function Streifen({ ergebnisse, sichtbar, onMarkiere }: Props) {
  const gedruckt = ergebnisse.slice(0, sichtbar);
  const ok = gedruckt.filter((e) => e.status === "ok").length;

  return (
    <aside className="streifen" aria-label="Prüfstreifen">
      <div className="schlitz" aria-hidden="true" />
      <div className="papier">
        {GRUPPEN.map((gruppe) => {
          const zeilen = gedruckt.filter((e) => e.gruppe === gruppe);
          return zeilen.length > 0 && (
            <section key={gruppe}>
              <h2>{gruppe}</h2>
              <ul>
                {zeilen.map((e) => (
                  <motion.li key={e.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.12 }}>
                    <button
                      type="button"
                      className={e.status}
                      onMouseEnter={() => onMarkiere(e.felder)}
                      onMouseLeave={() => onMarkiere([])}
                      onFocus={() => onMarkiere(e.felder)}
                      onBlur={() => onMarkiere([])}
                      onClick={() => onMarkiere(e.felder)}
                    >
                      <span>{e.titel}</span>
                      <span className="wert">{e.wert}</span>
                      {e.erwartet && <><span>richtig wäre</span><span className="wert">{e.erwartet}</span></>}
                      {e.text && <span className="grund">{e.text}</span>}
                      {e.status !== "ok" && <span className="grund">{e.quelle}</span>}
                    </button>
                  </motion.li>
                ))}
              </ul>
            </section>
          );
        })}
        <p className="zaehler"><span>In Ordnung</span><span className="wert">{ok} von {ergebnisse.length}</span></p>
      </div>
    </aside>
  );
}
