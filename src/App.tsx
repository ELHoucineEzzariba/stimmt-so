import { useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import buerobedarf from "./beispiele/buerobedarf.xml?raw";
import seminar from "./beispiele/seminar.xml?raw";
import telefon from "./beispiele/telefon.xml?raw";
import handwerk from "./beispiele/handwerk.pdf?url";
import { korrigiere, type Aenderung } from "./kern/korrigieren";
import { Lesefehler, leseRechnung } from "./kern/lesen";
import { pruefe } from "./kern/pruefen";
import type { Rechnung } from "./kern/rechnung";
import { Beleg } from "./ui/Beleg";
import { Buchung } from "./ui/Buchung";
import { Korrektur } from "./ui/Korrektur";
import { Regelwerk } from "./ui/Regelwerk";
import { Streifen } from "./ui/Streifen";
import { Urteil, type Stand } from "./ui/Urteil";

type Quelle = { id: string; name: string; rechnung: Rechnung; /** Zum Vergleichen mit dem Original */ pdf?: string };

const BEISPIELE = [
  { id: "telefon", name: "Telefon", xml: telefon },
  { id: "seminar", name: "Seminar", xml: seminar },
  { id: "buerobedarf", name: "Bürobedarf", xml: buerobedarf },
  { id: "handwerk", name: "Malerarbeiten, PDF", pdf: handwerk },
];
const START: Quelle = { id: "telefon", name: "Telefon", rechnung: leseRechnung(telefon) };
const MAX_BYTES = 5_000_000;
const TAKT = 130;

export function App() {
  const ruhig = useReducedMotion();
  const [quelle, setQuelle] = useState(START);
  const [rechnung, setRechnung] = useState(START.rechnung);
  const [korrektur, setKorrektur] = useState<{ vorher: Rechnung; aenderungen: Aenderung[] } | null>(null);
  const [liest, setLiest] = useState(false);
  const auftrag = useRef(0);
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

  const vorschlag = useMemo(() => korrigiere(rechnung), [rechnung]);
  const nichtBerechenbar = useMemo(
    () => pruefe(vorschlag.rechnung).filter((e) => e.status === "fehler").map((e) => e.titel), [vorschlag]);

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

  /** Liest eine Rechnung ein. Kommt vorher schon die nächste, zählt nur die neueste. */
  async function lade(lese: () => Quelle | Promise<Quelle>) {
    const nummer = ++auftrag.current;
    setMeldung(null);
    setLiest(true);
    try {
      const neu = await lese();
      if (nummer !== auftrag.current) return;
      setRechnung(neu.rechnung);
      setQuelle(neu);
      setGeaendert(false);
      setKorrektur(null);
      setMarkiert([]);
      setGedruckt(0);
      setLauf((n) => n + 1);
    } catch (e) {
      if (nummer === auftrag.current) setMeldung(e instanceof Lesefehler ? e.message : "Die Datei konnte nicht gelesen werden");
    } finally {
      if (nummer === auftrag.current) setLiest(false);
    }
  }

  async function ausPdf(daten: ArrayBuffer): Promise<Rechnung> {
    const [{ lesePdf }, { pdfjs }] = await Promise.all([import("./kern/pdf"), import("./kern/pdfjs")]);
    return lesePdf(new Uint8Array(daten), pdfjs);
  }

  const beispiel = (b: (typeof BEISPIELE)[number]) => lade(async () => ({
    id: b.id, name: b.name, pdf: b.pdf,
    rechnung: b.pdf ? await ausPdf(await (await fetch(b.pdf)).arrayBuffer()) : leseRechnung(b.xml!),
  }));

  async function oeffne(f: File | undefined) {
    if (!f) return;
    if (f.size > MAX_BYTES) return setMeldung("Die Datei ist größer als 5 MB");
    await lade(async () => {
      // Der Anfang der Datei verrät ein PDF auch dann, wenn die Endung fehlt
      const pdf = /\.pdf$/i.test(f.name) || (await f.slice(0, 5).text()) === "%PDF-";
      if (!pdf) return { id: "eigene", name: f.name, rechnung: leseRechnung(await f.text()) };
      const rechnung = await ausPdf(await f.arrayBuffer());
      return { id: "eigene", name: f.name, rechnung, pdf: URL.createObjectURL(new Blob([f], { type: "application/pdf" })) };
    });
  }

  // Das eigene PDF wieder freigeben, sobald ein anderer Beleg auf dem Tisch liegt
  useEffect(() => () => {
    if (quelle.pdf?.startsWith("blob:")) URL.revokeObjectURL(quelle.pdf);
  }, [quelle]);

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
              <button key={b.id} type="button" aria-pressed={quelle.id === b.id} onClick={() => void beispiel(b)}>{b.name}</button>
            ))}
            {quelle.id === "eigene" && <button type="button" aria-pressed="true">{quelle.name}</button>}
          </div>
          <button type="button" className="knopf" onClick={() => datei.current?.click()}>{liest ? "Wird gelesen" : "Eigene Rechnung öffnen"}</button>
          <input ref={datei} type="file" accept=".pdf,.xml,application/pdf,text/xml,application/xml" hidden
            onChange={(e) => {
              void oeffne(e.target.files?.[0]);
              e.target.value = "";
            }} />
          <p className="leise">PDF oder XML wählen oder hierher ziehen. Die Datei bleibt in deinem Browser</p>
        </div>
        <p className="meldung" role="alert">{meldung}</p>
        {quelle.pdf && (
          <p className="herkunft">
            {rechnung.format === "PDF"
              ? "Aus dem Text des PDFs gelesen, vergleiche die Zahlen kurz mit dem Original."
              : "In diesem PDF steckt eine E-Rechnung, die Zahlen stammen direkt aus ihren Daten."}{" "}
            <a href={quelle.pdf} target="_blank" rel="noreferrer">PDF ansehen</a>
          </p>
        )}

        {(korrektur || stand === "falsch") && (
          <Korrektur
            rechnung={rechnung}
            aenderungen={korrektur?.aenderungen ?? vorschlag.aenderungen}
            erledigt={!!korrektur}
            offen={nichtBerechenbar}
            onKorrigiere={() => {
              setKorrektur({ vorher: rechnung, aenderungen: vorschlag.aenderungen });
              setRechnung(vorschlag.rechnung);
            }}
            onZurueck={() => {
              setRechnung(korrektur!.vorher);
              setKorrektur(null);
            }}
          />
        )}

        <div className="tisch">
          <Beleg
            key={lauf}
            rechnung={rechnung}
            stand={stand}
            falsch={ergebnisse.slice(0, sichtbar).filter((e) => e.status !== "ok").flatMap((e) => e.felder)}
            markiert={markiert}
            korrigiert={korrektur?.aenderungen.map((a) => a.feld) ?? []}
            geaendert={geaendert}
            onAendern={(neu) => {
              setRechnung(neu);
              setKorrektur(null);
              setGeaendert(true);
              setGedruckt(Infinity);
            }}
            onZurueck={() => {
              setRechnung(quelle.rechnung);
              setKorrektur(null);
              setGeaendert(false);
            }}
          />
          <Streifen ergebnisse={ergebnisse} sichtbar={sichtbar} onMarkiere={setMarkiert} />
        </div>
      </main>

      <Buchung key={`b${lauf}`} rechnung={rechnung} stand={stand} korrigiert={!!korrektur} />
      <Regelwerk />
      {zieht && <div className="ablage" aria-hidden="true">Loslassen zum Prüfen</div>}
    </div>
  );
}
