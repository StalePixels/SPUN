"use client";

import { useRouter } from "next/navigation";
import type { ChangeEvent, SubmitEvent } from "react";
import Button from "react-bootstrap/Button";
import Col from "react-bootstrap/Col";
import Form from "react-bootstrap/Form";
import InputGroup from "react-bootstrap/InputGroup";
import Row from "react-bootstrap/Row";
import { appsHref, NO_CATEGORY, type AppFilter, type AppsPath } from "@/lib/appfilter";

type Choice = { value: string; label: string };

const VISIBILITY = [
  { value: "listed", label: "Listed" },
  { value: "unlisted", label: "Unlisted" },
  { value: "secret", label: "Secret" },
];
const STATUS = [
  { value: "live", label: "Live" },
  { value: "deleted", label: "Deleted" },
  { value: "all", label: "All" },
];
const ALL = { value: "", label: "All" };

// The owner and status lists show only when the filter has them.
export function AppFilters({
  path,
  filter,
  owners = [],
  categories,
}: {
  path: AppsPath;
  filter: Partial<AppFilter>;
  owners?: string[];
  categories: { slug: string; name: string }[];
}) {
  const router = useRouter();
  // The form has the text typed in the search box too, so a change of a list keeps it.
  const show = (form: HTMLFormElement) => router.push(appsHref(path, Object.fromEntries(new FormData(form))));
  const list = (name: keyof AppFilter, label: string, choices: Choice[]) => (
    <Col xs={6} md>
      <Form.Label htmlFor={`apps-${name}`}>{label}</Form.Label>
      <Form.Select
        id={`apps-${name}`}
        name={name}
        data-testid={`apps-${name}`}
        value={filter[name]}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => event.target.form && show(event.target.form)}
      >
        {choices.map(({ value, label: text }) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </Form.Select>
    </Col>
  );
  return (
    <Form
      role="search"
      className="mb-4"
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        show(event.currentTarget);
      }}
    >
      <Row className="g-3 align-items-end">
        <Col xs={12} md={4}>
          <Form.Label htmlFor="apps-q">Search</Form.Label>
          <InputGroup>
            <Form.Control
              key={filter.q}
              id="apps-q"
              type="search"
              name="q"
              defaultValue={filter.q}
              placeholder="Title, app id or alias"
              data-testid="apps-q"
            />
            <Button type="submit" aria-label="Search" data-testid="apps-search">
              <i className="bi bi-search" />
            </Button>
          </InputGroup>
        </Col>
        {filter.owner !== undefined && list("owner", "Owner", [ALL, ...owners.map((name) => ({ value: name, label: name }))])}
        {list("category", "Category", [
          ALL,
          ...categories.map(({ slug, name }) => ({ value: slug, label: name })),
          { value: NO_CATEGORY, label: "None" },
        ])}
        {list("visibility", "Visibility", [ALL, ...VISIBILITY])}
        {filter.status !== undefined && list("status", "Status", STATUS)}
      </Row>
    </Form>
  );
}
