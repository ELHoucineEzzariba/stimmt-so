import { useEffect, useState } from "react";
import type { Aenderung } from "../kern/korrigieren";
import type { Rechnung } from "../kern/rechnung";

type Props = { rechnung: Rechnung; aenderungen: Aenderung[]; offen: string[] };

const kannTeilen = () => {
  try {
    return !!navigator.canShare?.({ files: [new File([""], "a.pdf", { type: "application/pdf" })] });
  } catch {
    return false;
  }
};

/** Korrekturvorschlag als PDF speichern oder über das Teilen-Menü des Geräts verschicken. */
export function Weitergeben({ rechnung, aenderungen, offen }: Props) {
  const [teilbar] = useState(kannTeilen);
  const [meldung, setMeldung] = useState("");

  // Schon jetzt laden: Zum Teilen darf nach dem Klick nur wenig Zeit vergehen
  useEffect(() => void import("../kern/vorschlag").catch(() => {}), []);

  async function versuche(tue: () => Promise<string>) {
    try {
      setMeldung(await tue());
    } catch (e) {
      // Wer das Teilen-Menü schließt, hat keinen Fehler gemacht
      setMeldung((e as Error)?.name === "AbortError" ? "" : "Das hat nicht geklappt, bitte versuch es noch einmal");
    }
  }

  async function datei() {
    const { alsPdf, dateiname, nachricht } = await import("../kern/vorschlag");
    const bytes = await alsPdf(rechnung, aenderungen, offen);
    return {
      pdf: new File([bytes as Uint8Array<ArrayBuffer>], dateiname(rechnung), { type: "application/pdf" }),
      text: nachricht(rechnung, aenderungen, offen),
    };
  }

  const speichere = () => versuche(async () => {
    const { pdf } = await datei();
    const url = URL.createObjectURL(pdf);
    const link = document.createElement("a");
    link.href = url;
    link.download = pdf.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "PDF gespeichert";
  });

  const teile = () => versuche(async () => {
    const { pdf, text } = await datei();
    await navigator.share({ files: [pdf], title: "Korrekturvorschlag", text });
    return "";
  });

  const kopiere = () => versuche(async () => {
    const { text } = await datei();
    await navigator.clipboard.writeText(text);
    return "Nachricht an den Verkäufer kopiert";
  });

  return (
    <>
      <div className="knoepfe">
        <button type="button" className="knopf" onClick={() => void speichere()}>Als PDF herunterladen</button>
        <button type="button" className="knopf leer" onClick={() => void (teilbar ? teile() : kopiere())}>
          {teilbar ? "Teilen" : "Nachricht kopieren"}
        </button>
      </div>
      <p className="leise" role="status">{meldung}</p>
    </>
  );
}
