"use client";

import ToggleButton from "react-bootstrap/ToggleButton";
import ToggleButtonGroup from "react-bootstrap/ToggleButtonGroup";
import { STATS_RANGES, type StatsRange } from "@/lib/clientstats";

export function StatsRangeButtons({ range, onChange }: { range: StatsRange; onChange: (range: StatsRange) => void }) {
  return (
    <ToggleButtonGroup type="radio" name="stats-range" value={range} onChange={onChange}>
      {STATS_RANGES.map((days) => (
        <ToggleButton
          key={days}
          id={`stats-range-${days}`}
          value={days}
          variant="outline-primary"
          data-testid={`stats-range-${days}`}
        >
          {days} days
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
