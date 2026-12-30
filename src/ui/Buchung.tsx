import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { alsCsv, bucheEin, KONTEN, schlageKontoVor, type Buchung as Zeile } from "../kern/buchen";
import type { Rechnung } from "../kern/rechnung";
import { schreibe } from "../kern/zahl";
import type { Stand } from "./Urteil";

/** T-Konto, wie man es in der Buchführung zeichnet: links Soll, rechts Haben. */
function TKonto({ zeile, seite, i }: { zeile: Zeile; seite: "soll" | "haben"; i: number }) {
  return (
    <motion.li className="tkonto" layout initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
      viewport={{ once: true, amount: 0.3 }} transition={{ duration: 0.4, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}>
      <p><strong>{zeile.konto}</strong> {zeile.name}</p>
      <div>
        <span>{seite === "soll" && schreibe(zeile.betrag)}</span>
        <span>{seite === "haben" && schreibe(zeile.betrag)}</span>
      </div>
    </motion.li>
  );
}

export function Buchung({ rechnung: r, stand, korrigiert }: { rechnung: Rechnung; stand: Stand; korrigiert: boolean }) {
  const vorschlaege = r.positionen.map((p) => schlageKontoVor(p.name));
  const [konten, setKonten] = useState(() => vorschlaege.map((v) => v.konto));
  const satz = bucheEin(r, konten);
  const frei = stand === "richtig" && satz.ausgeglichen;

  function speichere() {
    // Das Zeichen am Anfang sagt Excel, dass Umlaute in UTF-8 stehen
    const url = URL.createObjectURL(new Blob(["\ufeff", alsCsv(r, satz)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `buchung-${(r.nummer ?? "rechnung").replace(/[^\w-]+/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="buchung" aria-labelledby="buchung-titel">
      <div className="innen">
        <div className="buchungskopf">
          <h2 id="buchung-titel">{frei ? "Und so wird gebucht" : "Erst klären, dann buchen"}</h2>
          <p>{frei && korrigiert
            ? "So sähe die Buchung mit den korrigierten Beträgen aus. Buche erst, wenn die berichtigte Rechnung da ist"
            : frei
            ? "Die Kosten und die Vorsteuer stehen links im Soll, die Schuld beim Lieferanten rechts im Haben"
            : "Eine fehlerhafte Rechnung geht zurück an den Lieferanten. Der Vorschlag steht trotzdem schon bereit"}</p>
        </div>

        <ul className="kontenwahl">
          {r.positionen.map((p, i) => (
            <li key={i}>
              <label htmlFor={`konto-${i}`}>{p.name ?? `Position ${i + 1}`}</label>
              <select id={`konto-${i}`} value={konten[i]} onChange={(e) => setKonten(konten.map((k, n) => (n === i ? e.target.value : k)))}>
                {Object.entries(KONTEN).map(([nummer, name]) => <option key={nummer} value={nummer}>{nummer} {name}</option>)}
              </select>
              {!vorschlaege[i]?.sicher && konten[i] === vorschlaege[i]?.konto && <small>Kein passendes Stichwort, bitte selbst wählen</small>}
            </li>
          ))}
        </ul>

        <div className="tkonten" data-gesperrt={!frei || undefined}>
          <ul><AnimatePresence mode="popLayout">{satz.soll.map((z, i) => <TKonto key={z.konto + z.name} zeile={z} seite="soll" i={i} />)}</AnimatePresence></ul>
          <p className="an">an</p>
          <ul>{satz.haben.map((z, i) => <TKonto key={z.konto} zeile={z} seite="haben" i={i + satz.soll.length} />)}</ul>
        </div>

        <button type="button" className="knopf hell" disabled={!frei} onClick={speichere}>Buchung als CSV speichern</button>
      </div>
    </section>
  );
}
