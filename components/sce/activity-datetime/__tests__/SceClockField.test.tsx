// @vitest-environment jsdom
import { render, fireEvent, cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SceClockField, clockValue } from "../SceClockField";
import { formatTime, formatDateTime } from "@/lib/tenant-runtime/formatters";

afterEach(cleanup);

describe("24-hour clock", () => {
  it.each(["en-US","de-CH","fr-CH","en-US-u-hc-h12"])("shows midnight through evening in %s",locale=>{
    const config={locale,timezone:"Europe/Zurich"};
    for(const [utc,local] of [["23:00","00:00"],["07:05","08:05"],["11:00","12:00"],["17:30","18:30"],["22:59","23:59"]]){
      const instant="2027-01-01T"+utc+":00Z";
      expect(formatTime(instant,config)).toBe(local);
      expect(formatDateTime(instant,config)).toContain(local);
    }
  });
  it.each(["24:00","23:60","6:30 PM","18:3","-123","00000"])("rejects %s",input=>{
    expect(clockValue(input)).toBe("");
  });
  it("submits one local value and never submits the last valid value during invalid edits",()=>{
    const update=vi.fn();
    const {container}=render(<form><SceClockField withDate name="start" defaultValue="2027-01-02T18:30" onChange={update}/></form>);
    const time=screen.getByRole("textbox");
    const form=container.querySelector("form")!;
    const data=()=>new FormData(form).getAll("start");
    expect(data()).toEqual(["2027-01-02T18:30"]);
    fireEvent.change(time,{target:{value:"25:00"}});
    expect(form.checkValidity()).toBe(false);
    expect(data()).toEqual([""]);
    fireEvent.change(time,{target:{value:"0000"}});
    expect(form.checkValidity()).toBe(true);
    expect(data()).toEqual(["2027-01-02T00:00"]);
    fireEvent.change(container.querySelector("input[type=date]")!,{target:{value:"2027-02-01"}});
    expect(update).toHaveBeenLastCalledWith("2027-02-01T00:00");
  });
  it("keeps a suggested time in sync and accepts compact keyboard input",()=>{
    const update=vi.fn();
    const {rerender}=render(<SceClockField value="09:00" onChange={update}/>);
    const field=screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(field,{target:{value:"1830"}});
    expect(update).toHaveBeenLastCalledWith("18:30");
    expect(field.value).toBe("18:30");
    rerender(<SceClockField value="20:45" onChange={update}/>);
    expect(field.value).toBe("20:45");
  });

  it("selects the existing time and explains invalid entries",()=>{
    render(<SceClockField defaultValue="18:30" aria-describedby="hint"/>);
    const field=screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.focus(field);
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(5);
    fireEvent.change(field,{target:{value:"24:10"}});
    const alert=screen.getByRole("alert");
    fireEvent.blur(field);
    expect(screen.getByRole("alert")).toBe(alert);
    expect(field.getAttribute("aria-describedby")).toBe("hint "+alert.id);
    fireEvent.change(field,{target:{value:"2030"}});
    expect(field.getAttribute("aria-describedby")).toBe("hint");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
