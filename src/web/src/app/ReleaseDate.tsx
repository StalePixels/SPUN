import { formatDay } from "@/lib/rules";
import { LocalTime } from "./LocalTime";

// The day of a release that is out; a release that is not out yet is marked, with its time.
export function ReleaseDate({ releaseDate, releasedAt, now }: { releaseDate: string; releasedAt: string; now: Date }) {
  if (new Date(releasedAt) <= now) {
    return formatDay(releaseDate);
  }
  return (
    <>
      <span className="badge text-bg-info me-2" data-testid="release-scheduled">
        <i className="bi bi-clock me-1" />
        Scheduled
      </span>
      <LocalTime iso={releasedAt} testId="release-time" />
    </>
  );
}
