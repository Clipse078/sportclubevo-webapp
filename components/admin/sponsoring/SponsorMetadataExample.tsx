"use client";

import { useState } from "react";
import { SponsorBillingFields } from "./SponsorBillingFields";
import { SponsorCompanyFields } from "./SponsorCompanyFields";
import { SponsorLabelPills, SponsorLabelsField } from "./SponsorLabelsField";
import { EMPTY_SPONSOR_BILLING_ADDRESS, readSponsorCompanyFields } from "@/lib/sponsoring/sponsor-billing-details";
import { sponsorLabelKey, type SponsorLabelColors } from "@/lib/sponsoring/sponsor-labels";

const initial = readSponsorCompanyFields({
  companyStreet:"Musterstrasse 12", companyPostalCode:"4123", companyCity:"Allschwil", companyCountry:"Schweiz",
  companyPhone:"+41 61 555 00 00", companyEmail:"info@example.invalid", websiteUrl:"https://example.invalid",
});
/** Preview-only, local-state example: never calls the sponsorship API. */
export function SponsorMetadataExample() {
  const [company,setCompany] = useState(initial);
  const [billing,setBilling] = useState({invoiceAddress:"",invoiceEmail:"buchhaltung@example.invalid",invoiceBillingAddress:EMPTY_SPONSOR_BILLING_ADDRESS,invoiceAddressSameAsCompany:false});
  const [labels,setLabels] = useState(["Vereinssponsor","Marcel Fischer Cup 2027","BGV-Cup 2027"]);
  const [colors,setColors] = useState<SponsorLabelColors>({"vereinssponsor":"copper","marcel fischer cup 2027":"blue","bgv-cup 2027":"teal"});
  return <section aria-label="Stammdaten-Simulation" className="min-w-0 space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
    <p className="text-sm text-[var(--text-2)]">Simulation · Beispiel AG · Keine Speicherung, kein Versand.</p>
    <SponsorLabelPills labels={labels} colors={colors} />
    <SponsorLabelsField labels={labels} options={["Partner"]} colors={colors} onChange={setLabels} onColorChange={(label,color)=>setColors(previous=>({...previous,[sponsorLabelKey(label)]:color}))} />
    <SponsorCompanyFields values={company} onChange={setCompany} />
    <SponsorBillingFields values={{...company,...billing}} onChange={setBilling} />
  </section>;
}
