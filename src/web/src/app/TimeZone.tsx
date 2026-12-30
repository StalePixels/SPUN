"use client";

import { useSyncExternalStore } from "react";
import { gmtOffset } from "@/lib/rules";

function subscribe() {
  return () => {};
}

// The browser's own zone, from the computer's clock settings, with its offset at the time in the field; at an empty
// one, now. The server cannot know it.
export function TimeZone({ utc }: { utc: string }) {
  const text = useSyncExternalStore(
    subscribe,
    () => {
      const date = utc === "" ? new Date() : new Date(utc);
      return `${Intl.DateTimeFormat().resolvedOptions().timeZone} (${gmtOffset(-date.getTimezoneOffset())})`;
    },
    () => "your browser's",
  );
  return <span data-testid="time-zone">Time zone: {text}.</span>;
}
