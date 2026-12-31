import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CopperGlyph } from "@/components/design-system/icons/CopperGlyph";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import s from "./invoice-choices.module.css";

const languages = {
  de: ["Rechnungen erstellen","Mitgliederbeiträge","Einzel-, Serien- und Familienrechnungen","Beiträge fakturieren","Weitere Rechnungen","Sponsoring, Anlässe, Material und Leistungen","Rechnung erstellen","Sponsoring prüfen"],
  fr: ["Créer des factures","Cotisations","Factures individuelles, groupées et familiales","Facturer les cotisations","Autres factures","Sponsoring, événements, matériel et prestations","Créer une facture","Vérifier le sponsoring"],
  it: ["Crea fatture","Quote associative","Fatture individuali, collettive e familiari","Fattura le quote","Altre fatture","Sponsor, eventi, materiale e servizi","Crea fattura","Verifica sponsor"],
  en: ["Create invoices","Membership fees","Individual, bulk and family invoices","Bill membership fees","Other invoices","Sponsorships, events, equipment and services","Create invoice","Review sponsorship"],
};
export function invoiceLabels(locale:string){
  const lang=locale.slice(0,2);
  const [title,fees,detail,bill,other,examples,create,requests]=languages[lang as keyof typeof languages]??languages.en;
  return {title,fees,detail,bill,other,examples,create,requests};
}

export default async function InvoiceChoices({locale,ctx,season}:{locale:string;ctx:FinanceAuthContext;season:string}){
  const t=invoiceLabels(locale);
  const { pendingSponsorInvoiceCount } = await import("@/lib/sponsoring/engagements/read");
  const pending=await pendingSponsorInvoiceCount(ctx);
  const tenantId=ctx.tenantId;
  const otherFirst=(process.env.SCE_OTHER_INVOICE_FIRST_TENANTS??"").split(",").some(id=>id.trim()===tenantId);
  const cards=[
    {id:"fees",icon:"members" as const,title:t.fees,body:[season,t.detail].filter(Boolean).join(" · "),action:t.bill},
    {id:"invoice",icon:"billing-invoice" as const,title:t.other,body:t.examples,action:t.create},
  ];
  return <section className={s.panel} aria-labelledby="invoice-heading">
    <h2 id="invoice-heading">{t.title}</h2>
    <div className={s.options}>
      {(otherFirst?cards.reverse():cards).map(({id,icon,title,body,action})=>
        <div key={id} className={s.option}>
          <Link className={s.choice} href={"/dashboard/finance?work="+id+"#finance-work"} prefetch={false}>
            <CopperGlyph name={icon} size={24}/>
            <span><strong>{title}</strong><small>{body}</small><b>{action} <ArrowRight data-icon-tone="inherit" size={15} aria-hidden/></b></span>
          </Link>
          {id==="invoice" && pending!==0 && <Link className={s.pending} href="/dashboard/finance?work=invoices#sponsor-invoice-requests" prefetch={false}>{t.requests}{pending===null?"":" · "+pending} ↗</Link>}
        </div>)}
    </div>
  </section>;
}
