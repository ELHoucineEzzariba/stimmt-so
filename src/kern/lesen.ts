import type { Partei, Rechnung } from "./rechnung";
import { lies, schreibe, summe } from "./zahl";

export class Lesefehler extends Error {}

type Knoten = Element | null | undefined;

const kinder = (knoten: Knoten, name: string) =>
  [...(knoten?.children ?? [])].filter((kind) => kind.localName === name);

/** Folgt einem Pfad aus Elementnamen, ohne sich um Namensräume zu kümmern. */
const finde = (knoten: Knoten, pfad: string): Knoten =>
  pfad.split("/").reduce<Knoten>((k, name) => kinder(k, name)[0], knoten);

const text = (knoten: Knoten, pfad?: string): string | null =>
  (pfad ? finde(knoten, pfad) : knoten)?.textContent?.trim() || null;

/** Zählt Zu- und Abschläge zusammen, Abschläge mit Minus. */
function nachlass(eintraege: { zuschlag: boolean; betrag: string | null }[]): string {
  const wert = summe(eintraege.map((e) => (e.zuschlag ? 1n : -1n) * (lies(e.betrag) ?? 0n)));
  return schreibe(wert, 0).replace(/\./g, "").replace(",", ".");
}

export function leseRechnung(xml: string): Rechnung {
  const dokument = new DOMParser().parseFromString(xml, "application/xml");
  const wurzel = dokument.documentElement;
  if (!wurzel || dokument.getElementsByTagName("parsererror").length > 0) {
    throw new Lesefehler("Die Datei ist keine gültige XML-Datei");
  }
  if (wurzel.localName === "Invoice") return ausUbl(wurzel);
  if (wurzel.localName === "CrossIndustryInvoice") return ausCii(wurzel);
  if (wurzel.localName === "CreditNote") {
    throw new Lesefehler("Das ist eine Gutschrift. Bisher werden nur Rechnungen geprüft");
  }
  throw new Lesefehler("In der Datei steckt keine E-Rechnung im Format UBL oder CII");
}

function ausUbl(r: Element): Rechnung {
  const partei = (pfad: string): Partei => {
    const p = finde(r, `${pfad}/Party`);
    const steuer = (schema: string) =>
      text(kinder(p, "PartyTaxScheme").find((s) => text(s, "TaxScheme/ID") === schema), "CompanyID");
    return {
      name: text(p, "PartyLegalEntity/RegistrationName") ?? text(p, "PartyName/Name"),
      strasse: text(p, "PostalAddress/StreetName"),
      plz: text(p, "PostalAddress/PostalZone"),
      ort: text(p, "PostalAddress/CityName"),
      land: text(p, "PostalAddress/Country/IdentificationCode"),
      ustId: steuer("VAT"),
      steuernummer: steuer("FC"),
    };
  };
  const zuAb = (k: Element) => ({ zuschlag: text(k, "ChargeIndicator") === "true", betrag: text(k, "Amount") });
  const waehrung = text(r, "DocumentCurrencyCode");
  // Es kann eine zweite Steuersumme in einer anderen Währung geben
  const steuersummen = kinder(r, "TaxTotal");
  const steuersumme =
    steuersummen.find((s) => finde(s, "TaxAmount")?.getAttribute("currencyID") === waehrung) ?? steuersummen[0];
  const total = finde(r, "LegalMonetaryTotal");

  return {
    format: "UBL",
    kennung: text(r, "CustomizationID"),
    nummer: text(r, "ID"),
    datum: text(r, "IssueDate"),
    waehrung,
    zahlbarBis: text(r, "DueDate"),
    leistungsdatum: text(r, "Delivery/ActualDeliveryDate"),
    leistungVon: text(r, "InvoicePeriod/StartDate"),
    leistungBis: text(r, "InvoicePeriod/EndDate"),
    kaeuferreferenz: text(r, "BuyerReference"),
    iban: text(r, "PaymentMeans/PayeeFinancialAccount/ID"),
    verkaeufer: partei("AccountingSupplierParty"),
    kaeufer: partei("AccountingCustomerParty"),
    positionen: kinder(r, "InvoiceLine").map((z) => ({
      name: text(z, "Item/Name"),
      menge: text(z, "InvoicedQuantity"),
      einheit: finde(z, "InvoicedQuantity")?.getAttribute("unitCode") ?? null,
      preis: text(z, "Price/PriceAmount"),
      basismenge: text(z, "Price/BaseQuantity"),
      nachlass: nachlass(kinder(z, "AllowanceCharge").map(zuAb)),
      netto: text(z, "LineExtensionAmount"),
      kategorie: text(z, "Item/ClassifiedTaxCategory/ID"),
      satz: text(z, "Item/ClassifiedTaxCategory/Percent"),
    })),
    anpassungen: kinder(r, "AllowanceCharge").map((a) => ({
      ...zuAb(a),
      kategorie: text(a, "TaxCategory/ID"),
      satz: text(a, "TaxCategory/Percent"),
    })),
    steuern: kinder(steuersumme, "TaxSubtotal").map((s) => ({
      kategorie: text(s, "TaxCategory/ID"),
      satz: text(s, "TaxCategory/Percent"),
      basis: text(s, "TaxableAmount"),
      betrag: text(s, "TaxAmount"),
      grund: text(s, "TaxCategory/TaxExemptionReason") ?? text(s, "TaxCategory/TaxExemptionReasonCode"),
    })),
    summen: {
      positionen: text(total, "LineExtensionAmount"),
      netto: text(total, "TaxExclusiveAmount"),
      steuer: text(steuersumme, "TaxAmount"),
      brutto: text(total, "TaxInclusiveAmount"),
      bezahlt: text(total, "PrepaidAmount"),
      rundung: text(total, "PayableRoundingAmount"),
      faellig: text(total, "PayableAmount"),
    },
  };
}

function ausCii(r: Element): Rechnung {
  const geschaeft = finde(r, "SupplyChainTradeTransaction");
  const vereinbarung = finde(geschaeft, "ApplicableHeaderTradeAgreement");
  const lieferung = finde(geschaeft, "ApplicableHeaderTradeDelivery");
  const abrechnung = finde(geschaeft, "ApplicableHeaderTradeSettlement");
  const total = finde(abrechnung, "SpecifiedTradeSettlementHeaderMonetarySummation");

  /** CII schreibt Tage als 20261231 */
  const tag = (knoten: Knoten, pfad: string) =>
    text(knoten, `${pfad}/DateTimeString`)?.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") ?? null;
  const partei = (name: string): Partei => {
    const p = finde(vereinbarung, name);
    const steuer = (schema: string) =>
      text(
        kinder(p, "SpecifiedTaxRegistration")
          .map((s) => finde(s, "ID"))
          .find((id) => id?.getAttribute("schemeID") === schema),
      );
    return {
      name: text(p, "Name"),
      strasse: text(p, "PostalTradeAddress/LineOne"),
      plz: text(p, "PostalTradeAddress/PostcodeCode"),
      ort: text(p, "PostalTradeAddress/CityName"),
      land: text(p, "PostalTradeAddress/CountryID"),
      ustId: steuer("VA"),
      steuernummer: steuer("FC"),
    };
  };
  const zuAb = (k: Element) => ({
    zuschlag: text(k, "ChargeIndicator/Indicator") === "true",
    betrag: text(k, "ActualAmount"),
  });

  return {
    format: "CII",
    kennung: text(r, "ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID"),
    nummer: text(r, "ExchangedDocument/ID"),
    datum: tag(r, "ExchangedDocument/IssueDateTime"),
    waehrung: text(abrechnung, "InvoiceCurrencyCode"),
    zahlbarBis: tag(abrechnung, "SpecifiedTradePaymentTerms/DueDateDateTime"),
    leistungsdatum: tag(lieferung, "ActualDeliverySupplyChainEvent/OccurrenceDateTime"),
    leistungVon: tag(abrechnung, "BillingSpecifiedPeriod/StartDateTime"),
    leistungBis: tag(abrechnung, "BillingSpecifiedPeriod/EndDateTime"),
    kaeuferreferenz: text(vereinbarung, "BuyerReference"),
    iban: text(abrechnung, "SpecifiedTradeSettlementPaymentMeans/PayeePartyCreditorFinancialAccount/IBANID"),
    verkaeufer: partei("SellerTradeParty"),
    kaeufer: partei("BuyerTradeParty"),
    positionen: kinder(geschaeft, "IncludedSupplyChainTradeLineItem").map((z) => {
      const preis = finde(z, "SpecifiedLineTradeAgreement/NetPriceProductTradePrice");
      const menge = finde(z, "SpecifiedLineTradeDelivery/BilledQuantity");
      const zeile = finde(z, "SpecifiedLineTradeSettlement");
      return {
        name: text(z, "SpecifiedTradeProduct/Name"),
        menge: text(menge),
        einheit: menge?.getAttribute("unitCode") ?? null,
        preis: text(preis, "ChargeAmount"),
        basismenge: text(preis, "BasisQuantity"),
        nachlass: nachlass(kinder(zeile, "SpecifiedTradeAllowanceCharge").map(zuAb)),
        netto: text(zeile, "SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount"),
        kategorie: text(zeile, "ApplicableTradeTax/CategoryCode"),
        satz: text(zeile, "ApplicableTradeTax/RateApplicablePercent"),
      };
    }),
    anpassungen: kinder(abrechnung, "SpecifiedTradeAllowanceCharge").map((a) => ({
      ...zuAb(a),
      kategorie: text(a, "CategoryTradeTax/CategoryCode"),
      satz: text(a, "CategoryTradeTax/RateApplicablePercent"),
    })),
    steuern: kinder(abrechnung, "ApplicableTradeTax").map((s) => ({
      kategorie: text(s, "CategoryCode"),
      satz: text(s, "RateApplicablePercent"),
      basis: text(s, "BasisAmount"),
      betrag: text(s, "CalculatedAmount"),
      grund: text(s, "ExemptionReason") ?? text(s, "ExemptionReasonCode"),
    })),
    summen: {
      positionen: text(total, "LineTotalAmount"),
      netto: text(total, "TaxBasisTotalAmount"),
      steuer: text(total, "TaxTotalAmount"),
      brutto: text(total, "GrandTotalAmount"),
      bezahlt: text(total, "TotalPrepaidAmount"),
      rundung: text(total, "RoundingAmount"),
      faellig: text(total, "DuePayableAmount"),
    },
  };
}
