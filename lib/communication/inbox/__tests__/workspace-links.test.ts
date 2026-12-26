import { expect, it } from "vitest";
import {
  communicationComposeLink, communicationLinks, communicationStart, directComposePath, dispatchComposePath,
} from "@/app/(admin)/dashboard/communication/workspace-links";

const access = {
  inbox: false, mitteilungen: false, mitteilungenSend: false, kampagnen: false,
  kampagnenSend: false, zielgruppen: false, vorlagen: false, emailSender: false,
};

it("retains the existing deep links and only exposes the allowed workspace destinations", () => {
  expect(communicationLinks({ ...access, inbox: true, zielgruppen: true })).toEqual([
    { key: "inbox", label: "Posteingang", href: "/dashboard/communication/inbox" },
    { key: "zielgruppen", label: "Zielgruppen", href: "/dashboard/communication/zielgruppen" },
  ]);
  expect(communicationStart({ ...access, mitteilungen: true })).toBe("/dashboard/communication/mitteilungen");
  expect(communicationStart({ ...access, vorlagen: true })).toBe("/dashboard/communication/vorlagen");
  expect(communicationStart(access)).toBeNull();
});

it("chooses a single contextual composer entry without extending permissions", () => {
  const inbox = "/dashboard/communication/inbox";
  const dispatch = "/dashboard/communication/mitteilungen";
  expect(communicationComposeLink(inbox, true, true)).toBe(directComposePath);
  expect(communicationComposeLink(inbox, true, false)).toBe(dispatchComposePath);
  expect(communicationComposeLink(dispatch + "/draft", true, true)).toBe(dispatchComposePath);
  expect(communicationComposeLink(dispatch, false, true)).toBe(directComposePath);
  expect(communicationComposeLink(dispatch, true, true)).toBeNull();
  expect(communicationComposeLink(inbox, false, false)).toBeNull();
  expect(communicationComposeLink(directComposePath, true, true)).toBeNull();
  expect(communicationComposeLink(dispatchComposePath, true, true)).toBeNull();
});
