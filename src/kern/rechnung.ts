export type Partei = {
  name: string | null;
  strasse: string | null;
  plz: string | null;
  ort: string | null;
  land: string | null;
  ustId: string | null;
  steuernummer: string | null;
};

export type Position = {
  name: string | null;
  menge: string | null;
  einheit: string | null;
  preis: string | null;
  basismenge: string | null;
  /** Nachlässe (negativ) und Zuschläge der Zeile, schon zusammengezählt. */
  nachlass: string;
  netto: string | null;
  kategorie: string | null;
  satz: string | null;
};

export type Steuerzeile = {
  kategorie: string | null;
  satz: string | null;
  basis: string | null;
  betrag: string | null;
  grund: string | null;
};

/** Abschlag oder Zuschlag auf die ganze Rechnung. */
export type Anpassung = { zuschlag: boolean; betrag: string | null; kategorie: string | null; satz: string | null };

export type Summen = {
  positionen: string | null;
  netto: string | null;
  steuer: string | null;
  brutto: string | null;
  bezahlt: string | null;
  rundung: string | null;
  faellig: string | null;
};

/** Beträge bleiben Text wie in der Datei. So geht beim Einlesen nichts verloren. */
export type Rechnung = {
  /** PDF heißt: aus dem sichtbaren Text gelesen, nicht aus einer XML. */
  format: "UBL" | "CII" | "PDF";
  kennung: string | null;
  nummer: string | null;
  datum: string | null;
  waehrung: string | null;
  zahlbarBis: string | null;
  leistungsdatum: string | null;
  leistungVon: string | null;
  leistungBis: string | null;
  kaeuferreferenz: string | null;
  iban: string | null;
  verkaeufer: Partei;
  kaeufer: Partei;
  positionen: Position[];
  anpassungen: Anpassung[];
  steuern: Steuerzeile[];
  summen: Summen;
};
