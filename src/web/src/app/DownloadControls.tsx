"use client";

import { usePathname, useRouter } from "next/navigation";
import Col from "react-bootstrap/Col";
import Form from "react-bootstrap/Form";
import Row from "react-bootstrap/Row";
import type { StatsRange } from "@/lib/clientstats";
import { StatsRangeButtons } from "./StatsRangeButtons";

type View = { app: string; range: StatsRange };

export function DownloadControls({ apps, app, range }: { apps: { id: string; title: string }[] } & View) {
  const router = useRouter();
  const pathname = usePathname();
  const show = (change: Partial<View>) => {
    const view = { app, range, ...change };
    const params = new URLSearchParams({ range: String(view.range) });
    if (view.app !== "") {
      params.set("app", view.app);
    }
    router.push(`${pathname}?${params}`, { scroll: false });
  };
  return (
    <Row className="g-3 align-items-end mb-4">
      <Col xs="auto">
        <Form.Label htmlFor="downloads-app">App</Form.Label>
        <Form.Select
          id="downloads-app"
          data-testid="downloads-app"
          value={app}
          onChange={(event) => show({ app: event.target.value })}
        >
          <option value="">All apps</option>
          {apps.map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </Form.Select>
      </Col>
      <Col xs="auto">
        <StatsRangeButtons range={range} onChange={(value) => show({ range: value })} />
      </Col>
    </Row>
  );
}
