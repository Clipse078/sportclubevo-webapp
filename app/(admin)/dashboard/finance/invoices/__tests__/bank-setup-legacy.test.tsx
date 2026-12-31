// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { BankSetup } from "../BankSetup";
import { issuerSchema, type Issuer } from "@/lib/finance/invoicing/model";
import { fallback } from "@/lib/finance/invoicing/theme";

const mocks = vi.hoisted(() => ({refresh:vi.fn(), command:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:mocks.refresh})}));
vi.mock("../actions",()=>({runInvoiceCommand:mocks.command}));
afterEach(()=>{cleanup();vi.resetAllMocks();});

const invalid:Issuer={
  name:"Fixture Club",iban:"legacy-invalid",street:"Fixtureweg",houseNumber:"1",
  postalCode:"4000",city:"Basel",countryCode:"CH",vatId:"",
};
const valid={...invalid,iban:"CH9300762011623852957"};
const props={tenantId:"fixture",name:"Fixture Club",appearance:fallback};

it("server-renders a legacy invalid bank profile without exposing it as a usable account",()=>{
  const html=renderToString(<BankSetup {...props} initial={invalid}/>);
  expect(html).toContain("Gespeicherte IBAN ungültig");
  expect(html).not.toContain("legacy-invalid");
  expect(html).not.toContain("QR-IBAN</p>");
  expect(issuerSchema.safeParse(invalid).success).toBe(false);
  expect(mocks.command).not.toHaveBeenCalled();
});

it("preserves the current valid account classification and masked collapsed heading",()=>{
  const ui=render(<BankSetup {...props} initial={valid}/>);
  expect(ui.getByText(/•••• 2957/)).toBeInTheDocument();
  expect(ui.getByText("CH93 0076 2011 6238 5295 7")).toBeInTheDocument();
  expect(ui.queryByText(/Gespeicherte IBAN ungültig/)).toBeNull();
  expect(ui.getByText("IBAN",{exact:true})).toBeInTheDocument();
  expect(mocks.command).not.toHaveBeenCalled();
});

it("allows correcting a legacy account but refuses invalid review and requires a valid explicit confirmation",async()=>{
  mocks.command.mockResolvedValue({});
  const ui=render(<BankSetup {...props} initial={invalid}/>);
  fireEvent.click(ui.getByRole("button",{name:"Bearbeiten"}));
  expect(ui.getByLabelText("IBAN oder QR-IBAN")).toHaveValue(invalid.iban);
  fireEvent.click(ui.getByRole("button",{name:"Angaben prüfen"}));
  expect(ui.getByText(/Bitte prüfen Sie das Feld/)).toBeInTheDocument();
  expect(mocks.command).not.toHaveBeenCalled();
  fireEvent.change(ui.getByLabelText("IBAN oder QR-IBAN"),{target:{value:"CH93 0076 2011 6238 5295 7"}});
  fireEvent.click(ui.getByRole("button",{name:"Angaben prüfen"}));
  expect(ui.getByRole("heading",{name:"Zahlungskonto bestätigen"})).toBeInTheDocument();
  expect(mocks.command).not.toHaveBeenCalled();
  fireEvent.click(ui.getByRole("button",{name:"Bankdaten speichern"}));
  await waitFor(()=>expect(ui.getByRole("status")).toHaveTextContent("Bankdaten und Design gespeichert."));
  expect(mocks.command).toHaveBeenCalledExactlyOnceWith("fixture",{kind:"profile",issuer:valid,previous:invalid});
  expect(mocks.refresh).toHaveBeenCalledOnce();
  expect(ui.queryByText(/Gespeicherte IBAN ungültig/)).toBeNull();
});
