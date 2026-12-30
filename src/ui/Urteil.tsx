import { AnimatePresence, motion } from "motion/react";
import type { Ergebnis } from "../kern/pruefen";

export type Stand = "prueft" | "richtig" | "falsch";

const WORTE: Record<Stand, string> = { prueft: "Stimmt’s?", richtig: "Stimmt so", falsch: "Stimmt nicht" };

/** Die Überschrift ist das Prüfergebnis. */
export function Urteil({ stand, fehler }: { stand: Stand; fehler: Ergebnis[] }) {
  const satz =
    stand === "prueft" ? "Jede Zahl wird nachgerechnet"
    : stand === "richtig" ? "Alle Zahlen gehen auf, alle geprüften Angaben sind da"
    : fehler.length === 1 ? `Ein Fehler: ${fehler[0]!.titel}`
    : `${fehler.length} Fehler, der erste: ${fehler[0]!.titel}`;

  return (
    <header className="kopf">
      <h1 aria-label="Stimmt so, der Prüfer für E-Rechnungen">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={stand} className="wort" aria-hidden="true">
            {[...WORTE[stand]].map((zeichen, i) => (
              <motion.span
                key={i}
                initial={{ y: "105%" }}
                animate={{ y: 0 }}
                exit={{ y: "-105%" }}
                transition={{ duration: 0.45, delay: i * 0.025, ease: [0.22, 1, 0.36, 1] }}
              >
                {zeichen === " " ? "\u00a0" : zeichen}
              </motion.span>
            ))}
          </motion.span>
        </AnimatePresence>
      </h1>
      <div className="vorspann">
        <p>Öffnet Rechnungen als PDF oder XML, rechnet sie nach und schlägt die Buchung vor</p>
        <p className="satz" aria-live="polite">{satz}</p>
      </div>
    </header>
  );
}
