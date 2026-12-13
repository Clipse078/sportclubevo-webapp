"use client";

import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from "react";
import { normalizeTimeInput } from "@/lib/sce/activity-datetime/sce-activity-datetime";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange"> & {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  "data-testid"?: string;
};

export function clockValue(raw: string) {
  if (!/^(?:\d{1,2}:\d{2}|\d{3,4})$/.test(raw)) return "";
  const parsed = normalizeTimeInput(raw);
  return parsed.ok ? parsed.normalized : "";
}

// Native time controls follow the device clock, even when the page locale is de-CH.
// Preserve the canonical HH:mm or YYYY-MM-DDTHH:mm value submitted by existing forms.
export function SceClockField({
  withDate = false, value, defaultValue, onChange, name, required, disabled,
  readOnly, id, className, "data-testid": testId, ...props
}: Props & { withDate?: boolean }) {
  const errorId = useId();
  const initial = value ?? defaultValue ?? "";
  const [draft, setDraft] = useState(initial);
  const [previous, setPrevious] = useState(value);
  const [last, setLast] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  const [touched,setTouched] = useState(false);
  const [date, time = ""] = withDate ? draft.split("T") : ["",draft];
  const clock = clockValue(time);
  const canonical = withDate ? (date && clock ? date+"T"+clock : "") : clock;

  // Reconcile external suggestions without losing a partial entry echoed as an empty value.
  if (value !== previous) {
    setPrevious(value);
    if (value !== undefined && value !== last) {
      setLast(value);
      setDraft(value);
      setTouched(false);
    }
  }

  useEffect(() => {
    const form = input.current?.form;
    if (!form || value !== undefined) return;
    function reset() {
      setDraft(defaultValue ?? "");
      setLast(undefined);
      setTouched(false);
    }
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [value, defaultValue]);

  function update(nextDate: string, raw: string) {
    const formatted = clockValue(raw);
    const next = withDate ? (nextDate && formatted ? nextDate+"T"+formatted : "") : formatted;
    setDraft(withDate ? nextDate+"T"+raw : raw);
    if (next !== last) {
      setLast(next);
      onChange?.(next);
    }
  }

  // Show complete errors before blur so the next target stays under the pointer.
  const complete = time.replace(":", "").length >= 4;
  const invalid = (complete || touched) && !!time && !clock;
  const field = <input {...props}
    id={withDate ? undefined : id}
    ref={input}
    className={[className, "tabular-nums min-w-0", invalid && "border-red-600"].filter(Boolean).join(" ")}
    type="text" inputMode="numeric" autoComplete="off" placeholder="HH:MM"
    data-testid={withDate && testId ? testId+"-time" : testId}
    aria-label={withDate ? (props["aria-label"] ?? "Uhrzeit")+" (24 h)" : props["aria-label"]}
    aria-invalid={invalid || props["aria-invalid"]}
    aria-describedby={[props["aria-describedby"], invalid && errorId].filter(Boolean).join(" ") || undefined}
    onFocus={event => {
      props.onFocus?.(event);
      if (!readOnly && !event.defaultPrevented && clock) event.currentTarget.select();
    }}
    title="24 Stunden · 00:00–23:59"
    pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
    required={required || !!date} disabled={disabled} readOnly={readOnly}
    value={time} onChange={e=>{
      const raw=e.target.value;
      update(date,/^\d{4}$/.test(raw) && clockValue(raw) ? clockValue(raw) : raw);
    }}
    onKeyDown={event=>{
      props.onKeyDown?.(event);
      if (!event.defaultPrevented && event.key==="Enter" && clock) update(date,clock);
    }}
    onBlur={event=>{
      props.onBlur?.(event);
      setTouched(true);
      if (clock) update(date,clock);
    }}
  />;
  const hidden = name ? <input type="hidden" name={name} disabled={disabled} value={canonical}/> : null;
  const error = invalid ? <span id={errorId} role="alert" className="block text-xs text-red-700">Uhrzeit zwischen 00:00 und 23:59 eingeben.</span> : null;
  if (!withDate) return <>{field}{hidden}{error}</>;
  return <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
    <input type="date" id={id} data-testid={testId} className={className}
      style={{flex:"2 1 9rem",minWidth:0}} aria-label={props["aria-label"]}
      aria-describedby={props["aria-describedby"]} aria-invalid={props["aria-invalid"]}
      disabled={disabled} readOnly={readOnly} required={required || !!time} value={date}
      onChange={e=>update(e.target.value,e.target.value ? time : "")}/>
    <span className="flex min-w-0 flex-[1_1_6rem]">{field}</span>
    {hidden}{error}
  </span>;
}
