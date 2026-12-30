const REGELN: [string, string, string][] = [
  ["Wer, wann, was", "Name, Anschrift, Steuernummer, Datum, Rechnungsnummer, Leistung und Zeitpunkt müssen dastehen", "§ 14 Abs. 4 UStG"],
  ["Menge × Preis", "Jede Position wird nachgerechnet, auch mit Rabatt oder Preisen je 100 Stück", "Eigene Rechenprobe"],
  ["Summen", "Positionen, Zu- und Abschläge, Netto, Steuer und Brutto müssen auf den Cent zusammenpassen", "EN 16931, BR-CO-10 bis 16"],
  ["Umsatzsteuer", "Für jeden Steuersatz wird der Betrag aus dem Netto neu berechnet und kaufmännisch gerundet", "EN 16931, BR-S-08 und BR-CO-17"],
  ["Zahlendreher", "Sind zwei benachbarte Ziffern vertauscht, sagt der Prüfer das dazu", "Alter Buchhaltertrick"],
  ["IBAN", "Die Prüfziffer verrät Tippfehler, bevor Geld auf ein falsches Konto geht", "ISO 13616"],
];

export function Regelwerk() {
  return (
    <section className="regelwerk" aria-labelledby="regeln-titel">
      <div className="innen">
        <h2 id="regeln-titel">Was hier geprüft wird</h2>
        <dl>
          {REGELN.map(([name, text, quelle]) => (
            <div key={name}><dt>{name}</dt><dd>{text}</dd><dd className="quelle">{quelle}</dd></div>
          ))}
        </dl>
        <div className="grenzen">
          <h3>Was der Prüfer nicht kann</h3>
          <p>Bei normalen PDF-Rechnungen liest er nur den Text, und das klappt nicht bei jedem Aufbau. Eingescannte Rechnungen, Rechnungen mit Bruttopreisen und Gutschriften kann er nicht lesen. Sonderfälle wie Kleinbetragsrechnungen oder die Umkehr der Steuerschuld kennt er nicht. Er ersetzt weder den offiziellen Validator noch eine Steuerberatung. Alle Beispielrechnungen sind erfunden.</p>
        </div>
        <footer>
          <p>Ein Projekt von El Houcine Ezzariba</p>
          <nav aria-label="Rechtliches"><a href="https://ezzariba.com">ezzariba.com</a><a href="https://ezzariba.com/impressum">Impressum</a><a href="https://ezzariba.com/datenschutz">Datenschutz</a></nav>
        </footer>
      </div>
    </section>
  );
}
