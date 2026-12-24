// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, within, cleanup } from "@testing-library/react";
import { useState } from "react";
import { SponsorLabelsField } from "@/components/admin/sponsoring/SponsorLabelsField";
import { sponsorLabelKey, type SponsorLabelColors } from "@/lib/sponsoring/sponsor-labels";

describe("Sponsor visual colour picker", () => {
  it("shows the exact palette, previews a change and closes with focus restored", () => {
    const change = vi.fn();
    function Fixture() {
      const [labels,setLabels] = useState(["Partner","BGV-Cup 2027"]);
      const [colors,setColors] = useState<SponsorLabelColors>({partner:"copper"});
      return <SponsorLabelsField labels={labels} options={[]} onChange={setLabels} colors={colors} onColorChange={(label, color) => { change(label,color); setColors(old=>({...old,[sponsorLabelKey(label)]:color})); }} />;
    }
    const { container } = render(<Fixture />);
    const trigger = screen.getByRole("button",{name:"Farbe für Partner: Kupfer"});
    fireEvent.click(trigger);
    const palette = screen.getByRole("group",{name:"Farbpalette für Partner"});
    expect(within(palette).getAllByRole("button")).toHaveLength(8);
    expect(within(palette).getByRole("button",{name:"Kupfer für Partner"}).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(palette).getByRole("button",{name:"Blau für Partner"}));
    expect(change).toHaveBeenCalledExactlyOnceWith("Partner","blue");
    expect(screen.getByRole("button",{name:"Farbe für Partner: Blau"})).toBeTruthy();
    expect(container.querySelector('[data-label-color="blue"]')?.textContent).toBe("Partner");
    expect(within(palette).getByRole("button",{name:"Blau für Partner"}).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(within(palette).getByRole("button",{name:"Blau für Partner"}),{key:"Escape"});
    expect(screen.queryByRole("group",{name:"Farbpalette für Partner"})).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button",{name:"Farbe für Partner: Blau"}));
    cleanup();
  });
  it("does not expose colour changes without a management callback", () => {
    render(<SponsorLabelsField labels={["Partner"]} options={[]} colors={{partner:"teal"}} onChange={()=>{}} />);
    expect(screen.queryByRole("button",{name:/Farbe für Partner/})).toBeNull();
    cleanup();
  });
});
