// @vitest-environment jsdom
import { expect,it } from "vitest";
import { render,screen,fireEvent,cleanup,within } from "@testing-library/react";
import {useState} from "react";
import { SponsorBillingFields } from "@/components/admin/sponsoring/SponsorBillingFields";
import { SponsorCompanyFields } from "@/components/admin/sponsoring/SponsorCompanyFields";
import { readSponsorCompanyFields } from "@/lib/sponsoring/sponsor-billing-details";
it("previews the actual linked QR address, preserves email and restores separate draft",()=>{
  function Fixture(){
    const [company,setCompany]=useState(readSponsorCompanyFields({companyStreet:"Musterstrasse 12",companyPostalCode:"4123",companyCity:"Allschwil",companyCountry:"Schweiz"}));
    const [billing,setBilling]=useState({invoiceAddress:"",invoiceEmail:"billing@example.invalid",invoiceBillingAddress:{street:"Separate",houseNumber:"1",postalCode:"4000",city:"Basel",countryCode:"CH"},invoiceAddressSameAsCompany:false});
    return <><SponsorCompanyFields values={company} onChange={setCompany}/><SponsorBillingFields values={{...company,...billing}} onChange={setBilling}/></>;
  }
  render(<Fixture/>);
  const address=screen.getByRole("group",{name:"Rechnungsadresse"});
  const toggle=screen.getByRole("switch",{name:"Identisch mit Firmenadresse"});
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect(within(address).queryByRole("textbox",{name:"Strasse",exact:true})).toBeNull();
  expect(within(address).getByText(/Musterstrasse 12\s+4123 Allschwil CH/)).toBeTruthy();
  expect((screen.getByRole("textbox",{name:"Rechnungs-E-Mail"}) as HTMLInputElement).value).toBe("billing@example.invalid");
  const company=screen.getByRole("group",{name:"Firmenkontakt"});
  fireEvent.change(within(company).getByRole("textbox",{name:"Ort",exact:true}),{target:{value:"Basel"}});
  expect(within(address).getByText(/Musterstrasse 12\s+4123 Basel CH/)).toBeTruthy();
  fireEvent.change(within(company).getByRole("textbox",{name:"Ort",exact:true}),{target:{value:""}});
  expect(within(address).getByRole("alert")).toBeTruthy();
  fireEvent.click(toggle);
  expect((within(address).getByRole("textbox",{name:"Strasse",exact:true}) as HTMLInputElement).value).toBe("Separate");
  cleanup();
});
