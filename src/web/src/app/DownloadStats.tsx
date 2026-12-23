import type { DownloadView } from "@/lib/downloads";
import { DownloadControls } from "./DownloadControls";
import { StatsChart } from "./StatsChart";

const CHART_LINES = 8;

export function DownloadStats({ apps, app, range, stats }: DownloadView) {
  const titles = new Map<string, string>(apps.map(({ id, title }) => [id, title]));
  const names = stats.values.map((value) => (app === null ? (titles.get(value) ?? value) : value));
  const points = stats.points.map(({ day, counts }) => ({ day, counts: counts.slice(0, CHART_LINES) }));
  const kind = app === null ? "apps" : "versions";
  return (
    <>
      <DownloadControls apps={apps} app={app ?? ""} range={range} />
      {names.length === 0 ? (
        <p className="text-body-secondary" data-testid="stats-empty">
          No downloads
        </p>
      ) : (
        <>
          <div className="card mb-4">
            <div className="card-body">
              <h2 className="h6 text-body-secondary">
                Downloads per day (UTC){names.length > CHART_LINES && `, top ${CHART_LINES} ${kind}`}
              </h2>
              <StatsChart values={names.slice(0, CHART_LINES)} points={points} />
            </div>
          </div>
          <table className="table table-sm" data-testid="stats-table">
            <thead>
              <tr>
                <th scope="col">{app === null ? "App" : "Version"}</th>
                <th scope="col" className="text-end">
                  Downloads in {range} days
                </th>
              </tr>
            </thead>
            <tbody>
              {stats.values.map((value, i) => (
                <tr key={value} data-testid="stats-row">
                  <td>{names[i]}</td>
                  <td className="text-end" data-testid={`stats-total-${value}`}>
                    {stats.totals[i]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
