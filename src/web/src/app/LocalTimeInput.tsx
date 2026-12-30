"use client";

import { useSyncExternalStore } from "react";
import Form from "react-bootstrap/Form";
import { isoTime } from "@/lib/rules";

function subscribe() {
  return () => {};
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function localInput(iso: string): string {
  if (iso === "") return "";
  const date = new Date(iso);
  return `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// The field is in the browser's time zone; the hidden field sends UTC. It holds the given
// time, to the second, until the user changes the field.
export function LocalTimeInput({
  name,
  utc,
  onChange,
  testId,
}: {
  name: string;
  utc: string;
  onChange: (utc: string) => void;
  testId: string;
}) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <>
      <Form.Control
        type="datetime-local"
        data-testid={testId}
        max="9999-12-30T23:59"
        value={hydrated ? localInput(utc) : ""}
        disabled={!hydrated}
        onChange={(event) => onChange(event.target.value === "" ? "" : isoTime(new Date(event.target.value)))}
        className="w-auto"
      />
      <input type="hidden" name={name} value={utc} />
    </>
  );
}
