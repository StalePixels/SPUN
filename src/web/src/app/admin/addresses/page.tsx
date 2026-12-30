import { headers } from "next/headers";
import Badge from "react-bootstrap/Badge";
import Table from "react-bootstrap/Table";
import { adminAddressAction, adminListIpRefusals, adminListIpRules, requireAdmin } from "@/lib/admin";
import type { AddressLimit } from "@/lib/addresses";
import { clientIpFrom } from "@/lib/clientip";
import { addressText, type RuleAction } from "@/lib/networks";
import { REFUSAL_DAYS } from "@/lib/refusallog";
import { Breadcrumbs } from "../../Breadcrumbs";
import { LocalTime } from "../../LocalTime";
import { AddressButtons } from "./AddressButtons";
import { RemoveRule } from "./RemoveRule";
import { RuleForm } from "./RuleForm";

const LIMITS: Record<AddressLimit, string> = {
  api: "API",
  mcp: "MCP",
  upload: "MCP upload",
  oauth: "OAuth",
  login: "SPUNServer logins",
  connections: "SPUNServer connections",
  total: "SPUNServer total",
};

function ActionBadge({ action }: { action: RuleAction | null }) {
  return (
    action && (
      <Badge bg={action === "allow" ? "success" : "danger"} data-testid="address-action" data-action={action}>
        {action === "allow" ? "Allowed" : "Denied"}
      </Badge>
    )
  );
}

export default async function AdminAddressesPage() {
  await requireAdmin();
  const own = addressText(clientIpFrom((await headers()).get("x-forwarded-for")));
  const ownAction = own === null ? null : await adminAddressAction(own);
  const rules = await adminListIpRules();
  const refusals = await adminListIpRefusals();
  return (
    <>
      <Breadcrumbs items={[{ label: "Admin", href: "/admin" }, { label: "IP addresses" }]} />
      <h1 className="h3 mb-3">IP addresses</h1>

      <div className="card mb-4" data-testid="address-own">
        <div className="card-header">
          <i className="bi bi-person me-1" />
          Your address
        </div>
        <div className="card-body d-flex align-items-center gap-2">
          {own === null ? (
            <span className="text-body-secondary">Unknown</span>
          ) : (
            <>
              <code data-testid="address-own-ip">{own}</code>
              <ActionBadge action={ownAction} />
              <AddressButtons address={own} actions={ownAction === "allow" ? [] : ["allow"]} />
            </>
          )}
        </div>
      </div>

      <div className="card mb-4">
        <div className="card-header">
          <i className="bi bi-shield-check me-1" />
          Rules
        </div>
        <div className="card-body">
          <RuleForm />
        </div>
        {rules.length === 0 ? (
          <p className="card-body text-body-secondary mb-0" data-testid="rules-none">No rules</p>
        ) : (
          <Table responsive className="mb-0 align-middle">
            <thead>
              <tr>
                <th>Network</th>
                <th>Rule</th>
                <th>Note</th>
                <th>Added by</th>
                <th>Added</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} data-testid={`rule-${rule.network}`}>
                  <td><code>{rule.network}</code></td>
                  <td><ActionBadge action={rule.action} /></td>
                  <td data-testid="rule-note">{rule.note}</td>
                  <td data-testid="rule-added-by">{rule.addedBy}</td>
                  <td><LocalTime iso={rule.createdAt.toISOString()} /></td>
                  <td className="text-end"><RemoveRule id={rule.id} /></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>

      <div className="card mb-4">
        <div className="card-header">
          <i className="bi bi-speedometer2 me-1" />
          Refused by a limit
        </div>
        <div className="card-body text-body-secondary">
          Clear removes the row. For API, MCP, MCP upload and OAuth it also resets the count, so the address can try
          again at once. It does not reset SPUNServer: a login limit ends with the minute, and a connection limit when
          connections close. For the connection limits, &ldquo;Limited now&rdquo; means refused in the last minute. Rows
          go {REFUSAL_DAYS} days after the last refusal.
        </div>
        {refusals.length === 0 ? (
          <p className="card-body text-body-secondary mb-0" data-testid="refusals-none">No refusals</p>
        ) : (
          <Table responsive className="mb-0 align-middle">
            <thead>
              <tr>
                <th>Address</th>
                <th>Limit</th>
                <th>First</th>
                <th>Last</th>
                <th className="text-end">Refusals</th>
                <th />
                <th />
              </tr>
            </thead>
            <tbody>
              {refusals.map((row) => (
                <tr key={`${row.limit} ${row.address}`} data-testid={`refusal-${row.limit}-${row.address}`}>
                  <td><code>{row.address}</code></td>
                  <td>{LIMITS[row.limit]}</td>
                  <td><LocalTime iso={row.createdAt.toISOString()} /></td>
                  <td><LocalTime iso={row.lastAt.toISOString()} /></td>
                  <td className="text-end" data-testid="refusal-count">{row.refusals}</td>
                  <td>
                    <div className="d-flex gap-1">
                      {row.limited && <Badge bg="warning" text="dark" data-testid="refusal-limited">Limited now</Badge>}
                      <ActionBadge action={row.action} />
                    </div>
                  </td>
                  <td>
                    <AddressButtons
                      address={row.address}
                      actions={(["allow", "deny"] as const).filter((action) => action !== row.action)}
                      clear={row.limit}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
    </>
  );
}
