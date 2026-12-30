import { AnimatePresence, motion } from "motion/react";
import { createContext, useContext, useState, type ReactNode } from "react";
import { tagAusText } from "../kern/ausText";
import type { Partei, Rechnung } from "../kern/rechnung";
import { ausEingabe, lies, schreibe } from "../kern/zahl";
import type { Stand } from "./Urteil";

const EINHEITEN: Record<string, string> = { H87: "Stück", C62: "Stück", MON: "Monat", DAY: "Tag", HUR: "Std.", KGM: "kg" };

const tag = (iso: string | null) => iso?.replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, "$3.$2.$1") ?? null;
const betrag = (text: string | null) => {
  const wert = lies(text);
  return wert === null ? (text ?? "") : schreibe(wert);
};

const Zustand = createContext<{ falsch: string[]; markiert: string[]; korrigiert: string[] }>({ falsch: [], markiert: [], korrigiert: [] });

/** Ein Feld auf dem Papier. Ist es falsch, zieht der Rotstift einen Kringel darum. */
function Feld({ id, children }: { id: string; children: ReactNode }) {
  const { falsch, markiert, korrigiert } = useContext(Zustand);
  return (
    <span className="feld" data-markiert={markiert.includes(id) || undefined} data-korrigiert={korrigiert.includes(id) || undefined}>
      {children}
      <AnimatePresence>
        {falsch.includes(id) && (
          <motion.svg className="kringel" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" exit={{ opacity: 0 }}>
            <motion.path
              d="M88 9C70 1 22 0 8 13c-13 13 10 25 44 25 33 0 47-11 44-21C92 5 58 1 30 5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.55, ease: "easeInOut" }}
            />
          </motion.svg>
        )}
      </AnimatePresence>
    </span>
  );
}

/** Zahl auf der Rechnung, die man direkt überschreiben kann. */
function Zahl({ id, name, wert, zeige = betrag, onWert }: {
  id: string; name: string; wert: string | null; zeige?: (t: string | null) => string; onWert: (neu: string) => void;
}) {
  const [entwurf, setEntwurf] = useState<string | null>(null);
  const text = entwurf ?? zeige(wert);
  return (
    <Feld id={id}>
      <input
        className="zahl"
        inputMode="decimal"
        aria-label={name}
        value={text}
        style={{ width: `${Math.max(text.length, 2) + 0.6}ch` }}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setEntwurf(e.target.value);
          onWert(ausEingabe(e.target.value));
        }}
        onBlur={() => setEntwurf(null)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </Feld>
  );
}

/** Im PDF kann eine Angabe übersehen worden sein. Dann lässt sie sich hier nachtragen. */
function Fehlt({ was, onNachtrag }: { was: string; onNachtrag?: (wert: string) => void }) {
  if (!onNachtrag) return <span className="fehlt">{was} fehlt</span>;
  return (
    <input className="nachtrag" aria-label={`${was} nachtragen`} placeholder={`${was} fehlt`}
      onBlur={(e) => e.target.value.trim() && onNachtrag(e.target.value.trim())}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
  );
}

function Anschrift({ partei, id, onNachtrag }: { partei: Partei; id: string; onNachtrag?: (neu: Partei) => void }) {
  const trage = (feld: "name" | "strasse") => onNachtrag && ((wert: string) => onNachtrag({ ...partei, [feld]: wert }));
  return (
    <Feld id={id}>
      <span className="anschrift">
        <strong>{partei.name ?? <Fehlt was="Name" onNachtrag={trage("name")} />}</strong>
        <span>{partei.strasse ?? <Fehlt was="Straße" onNachtrag={trage("strasse")} />}</span>
        <span>{partei.plz || partei.ort ? `${partei.plz ?? ""} ${partei.ort ?? ""}` : <Fehlt was="PLZ und Ort" onNachtrag={onNachtrag && ((wert) => {
          const [plz, ...ort] = wert.split(/\s+/);
          onNachtrag({ ...partei, plz: plz!, ort: ort.join(" ") || null });
        })} />}</span>
      </span>
    </Feld>
  );
}

type Props = {
  rechnung: Rechnung; stand: Stand; falsch: string[]; markiert: string[]; korrigiert: string[]; geaendert: boolean;
  onAendern: (neu: Rechnung) => void; onZurueck: () => void;
};

export function Beleg({ rechnung: r, stand, falsch, markiert, korrigiert, geaendert, onAendern, onZurueck }: Props) {
  const summe = (feld: keyof Rechnung["summen"]) => (neu: string) => onAendern({ ...r, summen: { ...r.summen, [feld]: neu } });
  const position = (i: number, feld: "menge" | "preis" | "netto") => (neu: string) =>
    onAendern({ ...r, positionen: r.positionen.map((p, n) => (n === i ? { ...p, [feld]: neu } : p)) });
  const steuer = (i: number, feld: "basis" | "betrag") => (neu: string) =>
    onAendern({ ...r, steuern: r.steuern.map((s, n) => (n === i ? { ...s, [feld]: neu } : s)) });
  const nachtrag = (aendere: (wert: string) => Partial<Rechnung>) =>
    r.format === "PDF" ? (wert: string) => onAendern({ ...r, ...aendere(wert) }) : undefined;
  const partei = (wer: "verkaeufer" | "kaeufer") =>
    r.format === "PDF" ? (neu: Partei) => onAendern({ ...r, [wer]: neu }) : undefined;
  const zeitpunkt = tag(r.leistungsdatum) ?? (r.leistungVon && r.leistungBis ? `${tag(r.leistungVon)} bis ${tag(r.leistungBis)}` : null);
  const nummer = r.verkaeufer.ustId ?? r.verkaeufer.steuernummer;

  return (
    <Zustand.Provider value={{ falsch, markiert, korrigiert }}>
      <motion.article
        className="beleg"
        aria-label="Rechnung"
        initial={{ y: 90, rotate: 2.5, opacity: 0 }}
        animate={{ y: 0, rotate: -0.6, opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="belegkopf">
          <Anschrift partei={r.verkaeufer} id="verkaeufer" onNachtrag={partei("verkaeufer")} />
          <Feld id="steuernummer">{nummer ? <span>{r.verkaeufer.ustId ? "USt-IdNr." : "Steuernr."} {nummer}</span> : <Fehlt was="Steuernummer" onNachtrag={nachtrag((w) => ({ verkaeufer: { ...r.verkaeufer, [/^[A-Z]{2}/.test(w) ? "ustId" : "steuernummer"]: w } }))} />}</Feld>
        </div>

        <div className="belegdaten">
          <Anschrift partei={r.kaeufer} id="kaeufer" onNachtrag={partei("kaeufer")} />
          <dl>
            <dt>Rechnung</dt><dd><Feld id="nummer">{r.nummer ?? <Fehlt was="Nummer" onNachtrag={nachtrag((nummer) => ({ nummer }))} />}</Feld></dd>
            <dt>Datum</dt><dd><Feld id="datum">{tag(r.datum) ?? <Fehlt was="Datum" onNachtrag={nachtrag((w) => ({ datum: tagAusText(w) }))} />}</Feld></dd>
            <dt>Leistung</dt><dd><Feld id="zeitpunkt">{zeitpunkt ?? <Fehlt was="Zeitpunkt" onNachtrag={nachtrag((w) => ({ leistungsdatum: tagAusText(w) }))} />}</Feld></dd>
            {r.kennung?.toLowerCase().includes("xrechnung") && (
              <><dt>Referenz</dt><dd><Feld id="referenz">{r.kaeuferreferenz ?? <Fehlt was="Referenz" />}</Feld></dd></>
            )}
          </dl>
        </div>

        <table>
          <thead><tr><th scope="col">Position</th><th scope="col">Menge</th><th scope="col">Preis</th><th scope="col">Netto</th></tr></thead>
          <tbody>
            {r.positionen.map((p, i) => (
              <tr key={i}>
                <th scope="row">{p.name ?? <Fehlt was="Bezeichnung" onNachtrag={nachtrag((name) => ({ positionen: r.positionen.map((q, n) => (n === i ? { ...q, name } : q)) }))} />}</th>
                <td>
                  <Zahl id={`pos.${i}.menge`} name={`Menge ${p.name}`} wert={p.menge} onWert={position(i, "menge")}
                    zeige={(t) => (lies(t) === null ? (t ?? "") : schreibe(lies(t)!, 0))} />
                  <small>{EINHEITEN[p.einheit ?? ""] ?? p.einheit}</small>
                </td>
                <td><Zahl id={`pos.${i}.preis`} name={`Preis ${p.name}`} wert={p.preis} onWert={position(i, "preis")} /></td>
                <td><Zahl id={`pos.${i}.netto`} name={`Netto ${p.name}`} wert={p.netto} onWert={position(i, "netto")} /></td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="belegfuss">
          <div className="bank">
            {r.iban && <p>Bitte überweisen an <Feld id="iban"><span>{r.iban.replace(/(.{4})(?=.)/g, "$1 ")}</span></Feld></p>}
            {r.zahlbarBis && <p>Zahlbar bis {tag(r.zahlbarBis)}</p>}
          </div>
          <dl className="summen">
            <dt>Summe Positionen</dt>
            <dd><Zahl id="summen.positionen" name="Summe Positionen" wert={r.summen.positionen} onWert={summe("positionen")} /></dd>
            {r.anpassungen.map((a, i) => (
              <div key={i} className="paar"><dt>{a.zuschlag ? "Zuschlag" : "Abschlag"}</dt><dd>{a.zuschlag ? "" : "-"}{betrag(a.betrag)}</dd></div>
            ))}
            <dt>Netto</dt>
            <dd><Zahl id="summen.netto" name="Netto" wert={r.summen.netto} onWert={summe("netto")} /></dd>
            {r.steuern.map((s, i) => (
              <div key={i} className="paar">
                <dt>{schreibe(lies(s.satz) ?? 0n, 0)} % auf <Zahl id={`steuer.${i}.basis`} name={`Netto zu ${s.satz} Prozent`} wert={s.basis} onWert={steuer(i, "basis")} /></dt>
                <dd><Zahl id={`steuer.${i}.betrag`} name={`Umsatzsteuer ${s.satz} Prozent`} wert={s.betrag} onWert={steuer(i, "betrag")} /></dd>
              </div>
            ))}
            <dt>Steuer gesamt</dt>
            <dd><Zahl id="summen.steuer" name="Steuer gesamt" wert={r.summen.steuer} onWert={summe("steuer")} /></dd>
            <dt className="gross">Brutto</dt>
            <dd className="gross"><Zahl id="summen.brutto" name="Brutto" wert={r.summen.brutto} onWert={summe("brutto")} /></dd>
            {r.summen.bezahlt && <><dt>Schon bezahlt</dt><dd>-{betrag(r.summen.bezahlt)}</dd></>}
            <dt>Zu zahlen, {r.waehrung ?? "EUR"}</dt>
            <dd><Zahl id="summen.faellig" name="Zu zahlen" wert={r.summen.faellig} onWert={summe("faellig")} /></dd>
          </dl>
        </div>

        <p className="tipp">
          {geaendert
            ? <button type="button" onClick={onZurueck}>Änderungen zurücknehmen</button>
            : "Probier es aus: Klick auf eine Zahl und ändere sie"}
        </p>

        <AnimatePresence>
          {stand !== "prueft" && (
            <motion.div
              key={stand}
              className={`stempel ${stand}`}
              aria-hidden="true"
              initial={{ scale: 2.4, opacity: 0, rotate: -4 }}
              animate={{ scale: 1, opacity: 1, rotate: -11 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.22, ease: [0.7, 0, 0.9, 0.4], delay: 0.12 }}
            >
              {stand === "richtig" ? "Geprüft" : "Zurück"}
              <small>{stand === "richtig" ? "rechnerisch richtig" : "bitte klären"}</small>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.article>
    </Zustand.Provider>
  );
}
