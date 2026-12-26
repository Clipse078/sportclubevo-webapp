import { expect, it } from "vitest";
import { communicationLinks, communicationStart } from "../workspace-links";

it("selects only permitted views across every capability combination", () => {
  for (let mask = 0; mask < 256; mask++) {
    const access = {
      inbox: !!(mask & 1), mitteilungen: !!(mask & 2), kampagnen: !!(mask & 4),
      zielgruppen: !!(mask & 8), vorlagen: !!(mask & 16), emailSender: !!(mask & 32),
      mitteilungenSend: !!(mask & 64), kampagnenSend: !!(mask & 128),
    };
    const allowed = ["inbox", "mitteilungen", "kampagnen", "zielgruppen", "vorlagen", "email-sender"]
      .filter((_, index) => mask & (1 << index));
    expect(communicationStart(access)).toBe(allowed.length ? "/dashboard/communication/" + allowed[0] : null);
    expect(communicationLinks(access).map(link => link.key)).toEqual(allowed.filter(k => !["vorlagen", "email-sender"].includes(k)));
  }
});
