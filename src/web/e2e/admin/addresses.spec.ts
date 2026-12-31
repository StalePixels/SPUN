import { execFileSync } from "node:child_process";
import type { APIRequestContext, Page } from "@playwright/test";
import {
  insertIpRule,
  insertOldIpRefusal,
  ipRefusalRows,
  ipRuleRows,
  removeIpRows,
  userByUsername,
} from "../support/db";
import { clickHydrated, expect, test as base, waitForHydration } from "../support/pages";
import { clearRateCount, ipPerMinute, setRateCount } from "../support/redis";
import { accounts } from "../support/settings";
import { openConnections, spunAnswers } from "../support/spunServer";

// The CMS believes X-Forwarded-For, so each request names its own address, all of them documentation
// addresses. Only the SPUNServer test makes a rule for a real address, that of this machine.
// The fixture has its own timeout and removes every rule and refusal, also after a failure. A test
// that makes a limit refuse calls refusing(): the servers hold refusals for 5 seconds before they
// write them, so the cleanup waits for that, and until SPUNServer has dropped a deny rule.
const OWN = "198.51.100.10";
const PATH = "/admin/addresses";
// The CMS and SPUNServer read the rules every 15 seconds.
const EFFECT = { timeout: 25_000, intervals: [500] };

const test = base.extend<{ refusing: () => void }>({
  extraHTTPHeaders: { "X-Forwarded-For": OWN },
  refusing: [
    async ({}, provide) => {
      let refused = false;
      await removeIpRows();
      await provide(() => {
        refused = true;
      });
      await removeIpRows();
      if (refused) {
        await new Promise((resolve) => setTimeout(resolve, 6000));
        await removeIpRows();
        await expect.poll(spunAnswers, EFFECT).toBe(true);
      }
    },
    { auto: true, timeout: 60_000 },
  ],
});

test.describe.configure({ timeout: 120_000 });

async function addRule(page: Page, network: string, action: "allow" | "deny", note = "") {
  const form = page.getByTestId("rule-add");
  await waitForHydration(form.getByTestId("rule-submit"));
  await form.getByTestId("rule-network").fill(network);
  await form.getByTestId("rule-note-field").fill(note);
  await form.getByTestId("rule-action").selectOption(action);
  await form.getByTestId("rule-submit").click();
}

const from = (request: APIRequestContext, ip: string, path: string, method = "GET") =>
  request.fetch(path, { method, headers: { "X-Forwarded-For": ip }, maxRedirects: 0 });

const statusFrom = async (request: APIRequestContext, ip: string, path: string, method?: string) =>
  (await from(request, ip, path, method)).status();

test("an admin allows their own address, and removes the rule", async ({ page }) => {
  await page.goto("/admin");
  await clickHydrated(page.getByTestId("admin-link-addresses"));
  await expect(page).toHaveURL(/\/admin\/addresses$/);
  await expect(page.getByTestId("rules-none")).toBeVisible();
  await expect(page.getByTestId("refusals-none")).toBeVisible();
  const own = page.getByTestId("address-own");
  await expect(own.getByTestId("address-own-ip")).toHaveText(OWN);
  await expect(own.getByTestId("address-action")).toHaveCount(0);

  await clickHydrated(own.getByTestId("address-allow"));
  await expect(own.getByTestId("address-action")).toHaveAttribute("data-action", "allow");
  await expect(own.getByTestId("address-allow")).toHaveCount(0);
  const admin = await userByUsername(accounts.admin.username);
  expect(await ipRuleRows()).toEqual([{ network: OWN, action: "allow", note: "", added_by: admin.id }]);

  await clickHydrated(page.getByTestId(`rule-${OWN}`).getByTestId("rule-remove"));
  await expect(page.getByTestId("rules-none")).toBeVisible();
  expect(await ipRuleRows()).toEqual([]);
});

test("an admin adds rules in one form each, and is refused bad and repeated networks and their own address", async ({ page }) => {
  await page.goto(PATH);
  await addRule(page, "203.0.113.77/24", "deny", "Scanner");
  const row = page.getByTestId("rule-203.0.113.0/24");
  await expect(row.getByTestId("address-action")).toHaveAttribute("data-action", "deny");
  await expect(row.getByTestId("rule-note")).toHaveText("Scanner");
  await expect(row.getByTestId("rule-added-by")).toHaveText(accounts.admin.username);
  await addRule(page, "2001:DB8:0:0::1/32", "allow");
  await expect(page.getByTestId("rule-2001:db8::/32")).toBeVisible();

  // Each code differs from the one before, so each wait sees its own submit.
  const error = page.getByTestId("rule-add").getByTestId("form-error");
  for (const [network, action, code] of [
    ["203.0.113.0/33", "deny", "addressRule.invalid"],
    ["::ffff:203.0.113.1/120", "allow", "addressRule.taken"],
    [OWN, "deny", "addressRule.own"],
    ["", "deny", "addressRule.invalid"],
    ["198.51.100.0/24", "deny", "addressRule.own"],
  ] as const) {
    await addRule(page, network, action);
    await expect(error, network).toHaveAttribute("data-error", code);
  }
  await page.getByTestId("rule-note-field").evaluate((field) => field.removeAttribute("maxlength"));
  await addRule(page, "192.0.2.1", "allow", "n".repeat(65));
  await expect(error).toHaveAttribute("data-error", "addressRule.noteLength");
  expect((await ipRuleRows()).map(({ network, action }) => [network, action])).toEqual([
    ["203.0.113.0/24", "deny"],
    ["2001:db8::/32", "allow"],
  ]);
});

test("an admin cannot remove the rule that keeps their own address out of a denied range", async ({ page }) => {
  const admin = await userByUsername(accounts.admin.username);
  await insertIpRule(OWN, "allow", admin.id);
  await insertIpRule("198.51.100.0/24", "deny", admin.id);
  await page.goto(PATH);
  const own = page.getByTestId(`rule-${OWN}`);
  await clickHydrated(own.getByTestId("rule-remove"));
  await expect(own.getByTestId("form-error")).toHaveAttribute("data-error", "addressRule.own");
  expect(await ipRuleRows()).toHaveLength(2);
  await clickHydrated(page.getByTestId("rule-198.51.100.0/24").getByTestId("rule-remove"));
  await expect(page.getByTestId("rule-198.51.100.0/24")).toHaveCount(0);
  await clickHydrated(own.getByTestId("rule-remove"));
  await expect(page.getByTestId("rules-none")).toBeVisible();
});

test("the CMS answers 403 to every request of a denied address, and to no other", async ({ page, request }) => {
  const [denied, allowed, other] = ["203.0.113.5", "203.0.113.9", "192.0.2.5"];
  const image = (await page.goto(PATH).then(() => page.locator("link[rel=stylesheet]").first().getAttribute("href"))) ?? "";
  const requests: [string, string?][] = [["/"], ["/catalogue"], ["/api/apps"], ["/llms.txt"], ["/index.md"], [image], ["/mcp", "POST"], ["/oauth/token", "POST"], ["/", "POST"], [PATH]];
  await addRule(page, allowed, "allow");
  await expect(page.getByTestId(`rule-${allowed}`)).toBeVisible();
  await addRule(page, "203.0.113.0/24", "deny");
  await expect(page.getByTestId("rule-203.0.113.0/24")).toBeVisible();

  await expect.poll(() => statusFrom(request, denied, "/"), EFFECT).toBe(403);
  for (const [path, method] of requests) {
    const answer = await from(request, denied, path, method);
    expect(answer.status(), `${method ?? "GET"} ${path}`).toBe(403);
    expect(answer.headers()["content-type"]).toContain("text/plain");
    for (const ip of [allowed, other, "unknown"]) {
      expect(await statusFrom(request, ip, path, method), `${ip} ${path}`).not.toBe(403);
    }
  }
  expect(await statusFrom(request, `192.0.2.1, ${denied}`, "/"), "the address the proxy added counts").toBe(403);
  expect(await statusFrom(request, `${denied}, ${other}`, "/"), "a forged entry does not").toBe(200);

  await clickHydrated(page.getByTestId("rule-203.0.113.0/24").getByTestId("rule-remove"));
  await expect(page.getByTestId("rule-203.0.113.0/24")).toHaveCount(0);
  await expect.poll(() => statusFrom(request, denied, "/"), EFFECT).toBe(200);
});

test("an address over the limit shows as limited; Clear resets its count and Allow ends its limit", async ({ page, request, refusing }) => {
  refusing();
  const [ip, second] = ["203.0.113.20", "203.0.113.21"];
  const names = [ip, second].flatMap((address) => [`ip:${address}`, `oauth:${address}`]);
  const since = new Date().toISOString();
  try {
    // Over the limit, not at it: the test can go into the next minute, which has had no request of its own.
    for (const name of names) await setRateCount(name, ipPerMinute + 1);
    expect(await statusFrom(request, ip, "/api/apps")).toBe(429);
    expect(await statusFrom(request, ip, "/api/apps")).toBe(429);
    expect(await statusFrom(request, ip, "/oauth/token", "POST")).toBe(429);
    expect(await statusFrom(request, second, "/api/apps")).toBe(429);
    await expect.poll(async () => (await ipRefusalRows()).length, EFFECT).toBe(3);
    expect(await ipRefusalRows()).toContainEqual({ address: ip, limit_name: "api", refusals: 2 });

    await insertOldIpRefusal("192.0.2.200", 8);
    await page.goto(PATH);
    const api = page.getByTestId(`refusal-api-${ip}`);
    const oauth = page.getByTestId(`refusal-oauth-${ip}`);
    await expect(api.getByTestId("refusal-count")).toHaveText("2");
    await expect(api.getByTestId("refusal-limited")).toBeVisible();
    await expect(oauth.getByTestId("refusal-limited")).toBeVisible();
    await expect(page.getByTestId("refusal-api-192.0.2.200"), "a row of 8 days ago").toHaveCount(0);

    await clickHydrated(api.getByTestId("address-clear"));
    await expect(api).toHaveCount(0);
    expect(await statusFrom(request, ip, "/api/apps")).toBe(401);
    expect(await statusFrom(request, ip, "/oauth/token", "POST"), "the other limit stays").toBe(429);

    await clickHydrated(oauth.getByTestId("address-allow"));
    await expect(oauth.getByTestId("address-action")).toHaveAttribute("data-action", "allow");
    await expect(oauth.getByTestId("refusal-limited")).toHaveCount(0);
    await expect
      .poll(async () => {
        await setRateCount(`oauth:${ip}`, ipPerMinute);
        return statusFrom(request, ip, "/oauth/token", "POST");
      }, EFFECT)
      .toBe(400);

    await clickHydrated(oauth.getByTestId("address-deny"));
    await expect(oauth.getByTestId("address-action")).toHaveAttribute("data-action", "deny");
    expect((await ipRuleRows()).map(({ network, action }) => [network, action])).toEqual([[ip, "deny"]]);

    // The next write of either server removes the old row.
    await setRateCount(`ip:${second}`, ipPerMinute);
    expect(await statusFrom(request, second, "/api/apps")).toBe(429);
    await expect.poll(async () => (await ipRefusalRows()).map((row) => row.address), EFFECT).not.toContain("192.0.2.200");

    const id = execFileSync("docker", ["ps", "-q", "--filter", "label=com.docker.compose.project=spun-e2e-cms"], { encoding: "utf8" }).trim();
    const log = execFileSync("sh", ["-c", 'docker logs --since "$1" "$2" 2>&1', "sh", since, id], { encoding: "utf8" });
    expect(log).not.toContain("203.0.113.");
  } finally {
    for (const name of names) await clearRateCount(name);
  }
});

test("SPUNServer records a refused address, and follows Deny and Allow without a restart", async ({ page, refusing }) => {
  refusing();
  expect(await openConnections(20)).toBe(16);
  await expect.poll(async () => (await ipRefusalRows()).map((row) => row.limit_name), EFFECT).toEqual(["connections"]);
  const [{ address, refusals }] = await ipRefusalRows();
  expect(refusals).toBe(4);

  await page.goto(PATH);
  const row = page.getByTestId(`refusal-connections-${address}`);
  await expect(row.getByTestId("refusal-limited")).toBeVisible();
  await clickHydrated(row.getByTestId("address-deny"));
  await expect(row.getByTestId("address-action")).toHaveAttribute("data-action", "deny");
  await expect.poll(spunAnswers, EFFECT).toBe(false);

  await clickHydrated(row.getByTestId("address-allow"));
  await expect(row.getByTestId("address-action")).toHaveAttribute("data-action", "allow");
  await expect.poll(spunAnswers, EFFECT).toBe(true);
  expect(await openConnections(20)).toBe(20);

  await clickHydrated(page.getByTestId(`rule-${address}`).getByTestId("rule-remove"));
  await expect(page.getByTestId("rules-none")).toBeVisible();
  await expect.poll(() => openConnections(20), { timeout: 30_000, intervals: [2000] }).toBe(16);
  await expect(page.getByTestId(`rule-${address}`)).toHaveCount(0);
});
