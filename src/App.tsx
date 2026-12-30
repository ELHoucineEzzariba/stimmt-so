import { useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import buerobedarf from "./beispiele/buerobedarf.xml?raw";
import seminar from "./beispiele/seminar.xml?raw";
import telefon from "./beispiele/telefon.xml?raw";
import { Lesefehler, leseRechnung } from "./kern/lesen";
import { pruefe } from "./kern/pruefen";
import type { Rechnung } from "./kern/rechnung";
import { Beleg } from "./ui/Beleg";
import { Buchung } from "./ui/Buchung";
import { Regelwerk } from "./ui/Regelwerk";
import { Streifen } from "./ui/Streifen";
import { Urteil, type Stand } from "./ui/Urteil";

const BEISPIELE = [
  { id: "telefon", name: "Telefon", xml: telefon },
  { id: "seminar", name: "Seminar", xml: seminar },
  { id: "buerobedarf", name: "Bürobedarf", xml: buerobedarf },
];
const MAX_BYTES = 5_000_000;
const TAKT = 130;

export function App() {
  const ruhig = useReducedMotion();
  const [quelle, setQuelle] = useState({ id: BEISPIELE[0]!.id, name: BEISPIELE[0]!.name, xml: BEISPIELE[0]!.xml });
  const [rechnung, setRechnung] = useState<Rechnung>(() => leseRechnung(BEISPIELE[0]!.xml));
  const [geaendert, setGeaendert] = useState(false);
  const [lauf, setLauf] = useState(0);
  const [gedruckt, setGedruckt] = useState(0);
  const [markiert, setMarkiert] = useState<string[]>([]);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [zieht, setZieht] = useState(false);
  const datei = useRef<HTMLInputElement>(null);

  const ergebnisse = useMemo(() => pruefe(rechnung), [rechnung]);
  const sichtbar = ruhig ? ergebnisse.length : Math.min(gedruckt, ergebnisse.length);
  const fertig = sichtbar === ergebnisse.length;
  const fehler = ergebnisse.filter((e) => e.status === "fehler");
  const stand: Stand = !fertig ? "prueft" : fehler.length > 0 ? "falsch" : "richtig";

  // Ein neuer Beleg wird Zeile für Zeile geprüft, danach reagiert alles sofort
  useEffect(() => {
    const takt = setInterval(() => setGedruckt((n) => n + 1), TAKT);
    const ende = setTimeout(() => {
      clearInterval(takt);
      setGedruckt(Infinity);
    }, 6000);
    return () => {
      clearInterval(takt);
      clearTimeout(ende);
    };
  }, [lauf]);

  useEffect(() => {
    document.documentElement.dataset.stand = stand;
  }, [stand]);

  function lade(neu: typeof quelle) {
    try {
      setRechnung(leseRechnung(neu.xml));
      setQuelle(neu);
      setGeaendert(false);
      setMeldung(null);
      setMarkiert([]);
      setGedruckt(0);
      setLauf((n) => n + 1);
    } catch (e) {
      setMeldung(e instanceof Lesefehler ? e.message : "Die Datei konnte nicht gelesen werden");
    }
  }

  async function oeffne(f: File | undefined) {
    if (!f) return;
    if (/\.pdf$/i.test(f.name)) return setMeldung("PDF geht noch nicht. Bitte die XML-Datei der E-Rechnung öffnen");
    if (f.size > MAX_BYTES) return setMeldung("Die Datei ist größer als 5 MB");
    lade({ id: "eigene", name: f.name, xml: await f.text() });
  }

  return (
    <div
      className="seite"
      onDragOver={(e) => {
        e.preventDefault();
        setZieht(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setZieht(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setZieht(false);
        void oeffne(e.dataTransfer.files[0]);
      }}
    >
      <main>
        <Urteil stand={stand} fehler={fehler} />

        <div className="leiste">
          <div className="belegwahl" role="group" aria-label="Beispielrechnung wählen">
            {BEISPIELE.map((b) => (
              <button key={b.id} type="button" aria-pressed={quelle.id === b.id} onClick={() => lade(b)}>{b.name}</button>
            ))}
            {quelle.id === "eigene" && <button type="button" aria-pressed="true">{quelle.name}</button>}
          </div>
          <button type="button" className="knopf" onClick={() => datei.current?.click()}>Eigene Rechnung öffnen</button>
          <input ref={datei} type="file" accept=".xml,text/xml,application/xml" hidden
            onChange={(e) => {
              void oeffne(e.target.files?.[0]);
              e.target.value = "";
            }} />
          <p className="leise">XML-Datei wählen oder hierher ziehen. Sie bleibt in deinem Browser</p>
        </div>
        <p className="meldung" role="alert">{meldung}</p>

        <div className="tisch">
          <Beleg
            key={lauf}
            rechnung={rechnung}
            stand={stand}
            falsch={ergebnisse.slice(0, sichtbar).filter((e) => e.status !== "ok").flatMap((e) => e.felder)}
            markiert={markiert}
            geaendert={geaendert}
            onAendern={(neu) => {
              setRechnung(neu);
              setGeaendert(true);
              setGedruckt(Infinity);
            }}
            onZurueck={() => {
              setRechnung(leseRechnung(quelle.xml));
              setGeaendert(false);
            }}
          />
          <Streifen ergebnisse={ergebnisse} sichtbar={sichtbar} onMarkiere={setMarkiert} />
        </div>
      </main>

      <Buchung key={`b${lauf}`} rechnung={rechnung} stand={stand} />
      <Regelwerk />
      {zieht && <div className="ablage" aria-hidden="true">Loslassen zum Prüfen</div>}
    </div>
  );
}
