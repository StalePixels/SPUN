import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { connectAdminTools, expect, test as base, uniqueClient, type AdminTools, type TestUser } from "../support/adminmcp";
import {
  grantRowsOfClient,
  insertLiveTerms,
  markAppDeleted,
  markGrantDeleted,
  releaseRow,
  restoreTerms,
  screenshotRows,
  setUserAdmin,
  setUserDisabled,
  setUserUploadLimit,
  termsSnapshot,
} from "../support/db";
import { readyNxi, stripesPng } from "../support/images";
import { connectMcpClient, MCP_URL, ORIGIN } from "../support/oauth";
import { releaseFile, todayUtc } from "../support/pages";
import { settings } from "../support/settings";
import { makeZip, sampleEntries, tempFiles } from "../support/zips";

// The one-time upload URLs of /mcp/admin, for apps of other users.

type UploadUrl = { url: string; fields: Record<string, string>; curl: string };
type Answer = { status: number; body: Record<string, unknown> };

const test = base.extend<{ target: { owner: TestUser; id: string } }>({
  target: async ({ people }, provide) => {
    const owner = await people.user();
    await provide({ owner, id: await people.app(owner, "Uploads") });
  },
});

const zip = makeZip(sampleEntries());
const BAD_TICKET = { status: 404, body: { error: { code: "upload.badTicket" } } };

// A plain fetch has no cookie, as curl has none.
async function post(url: string, data: Buffer, name: string, more: Record<string, string> = {}): Promise<Answer> {
  const form = new FormData();
  for (const [field, value] of Object.entries(more)) {
    form.set(field, value);
  }
  form.set("file", new File([new Uint8Array(data)], name));
  const response = await fetch(url, { method: "POST", body: form });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const postZip = (url: string) => post(url, zip, "game.zip");

const releaseUrl = async (tools: AdminTools, id: string, version: string) =>
  (await tools.ok<UploadUrl>("admin_upload_release", { id, version })).url;

const shotFiles = (owner: TestUser, id: string, slot: number) => [
  path.join(settings.dataDir, owner.username, "nxi", id, String(slot)),
  path.join(settings.dataDir, owner.username, "thumb", id, String(slot)),
  path.join(settings.assetDir, "screenshots", id, `${slot}.png`),
];

test("an admin uploads a release to another user's app with a one-time URL", async ({ tools, target: { owner, id } }) => {
  const files = tempFiles();
  try {
    const ticket = await tools.ok<UploadUrl>("admin_upload_release", { id: id.toUpperCase(), version: "1.0", changelog: "First." });
    expect(ticket.url).toMatch(new RegExp(`^${ORIGIN}/upload/admin/[A-Za-z0-9_-]{43}$`));
    expect(Object.keys(ticket.fields)).toEqual(["file"]);
    // The text of the release is the tool's, whatever comes with the file.
    expect(await post(ticket.url, zip, "game.zip", { version: "9.9", changelog: "Other." })).toEqual({
      status: 201,
      body: { serial: 1, dotMoves: [], coreMoves: [] },
    });
    expect(await releaseRow(id, 1)).toEqual({ version: "1.0", release_date: todayUtc(), changelog: "First.", deleted_at: null });
    expect(readFileSync(releaseFile(owner.username, id, 1)).equals(zip)).toBe(true);
    expect(await postZip(ticket.url), "a second use").toEqual(BAD_TICKET);

    const { curl } = await tools.ok<UploadUrl>("admin_upload_release", { id, version: "2.0", releaseDate: "2999-01-02" });
    const answer = execFileSync("sh", ["-c", curl.replace("ZIP_PATH", files.write("game.zip", zip))], { encoding: "utf8" });
    expect(JSON.parse(answer)).toMatchObject({ serial: 2 });
    expect(await releaseRow(id, 2)).toMatchObject({ version: "2.0", release_date: "2999-01-02" });

    expect(await postZip(await releaseUrl(tools, id, "3.0"))).toMatchObject({ status: 400, body: { error: { code: "release.waiting" } } });
    expect(await post(await releaseUrl(tools, id, "1.0"), zip, "game.zip")).toMatchObject({ body: { error: { code: "version.taken" } } });
    expect(await post(await releaseUrl(tools, id, "3.0"), Buffer.from("no zip"), "game.zip")).toMatchObject({
      status: 400,
      body: { error: { code: "file.notZip" } },
    });
    expect(await releaseRow(id, 3)).toBeUndefined();
  } finally {
    files.remove();
  }
});

test("the zip limit is that of the app's owner", async ({ tools, admin, target: { owner, id } }) => {
  const big = makeZip([{ name: "BIG.BIN", data: Buffer.alloc(4.5 * 1024 * 1024) }]);
  await setUserUploadLimit(admin.id, 10);
  const refused = await releaseUrl(tools, id, "1.0");
  expect(await post(refused, big, "big.zip")).toMatchObject({ status: 413, body: { error: { code: "api.bodyTooLarge" } } });
  await setUserUploadLimit(admin.id, null);
  await setUserUploadLimit(owner.id, 5);
  expect(await post(refused, big, "big.zip"), "the URL still works").toMatchObject({ status: 201 });
});

test("an admin uploads, replaces and clears a screenshot of another user's app", async ({ tools, target: { owner, id } }) => {
  const slotUrl = async (slot: number | string) => (await tools.ok<UploadUrl>("admin_upload_screenshot", { id, slot })).url;
  const first = await slotUrl(2);
  expect(await post(first, readyNxi(256), "shot.nxi")).toEqual({ status: 200, body: { slot: 2, width: 256 } });
  expect(await post(first, readyNxi(256), "shot.nxi"), "a second use").toEqual(BAD_TICKET);
  const [row] = await screenshotRows(id);
  expect(row).toMatchObject({ slot: 2, width: 256 });
  expect(await post(await slotUrl("2"), await stripesPng(320, 256), "shot.png")).toEqual({ status: 200, body: { slot: 2, width: 320 } });
  expect(await screenshotRows(id)).toEqual([expect.objectContaining({ slot: 2, width: 320 })]);
  expect(shotFiles(owner, id, 2).map((file) => existsSync(file))).toEqual([true, true, true]);
  expect(await post(await slotUrl(3), Buffer.from("no image"), "shot.png")).toMatchObject({
    status: 400,
    body: { error: { code: "screenshot.notImage" } },
  });

  await tools.ok("admin_delete_screenshot", { id, slot: 2 });
  expect(await screenshotRows(id)).toEqual([]);
  expect(shotFiles(owner, id, 2).map((file) => existsSync(file))).toEqual([false, false, false]);
  for (const slot of [2, 0, 6, "x"]) {
    await tools.refused("admin_delete_screenshot", { id, slot }, "screenshot.notFound");
  }
  for (const slot of [0, 6, "x"]) {
    await tools.refused("admin_upload_screenshot", { id, slot }, "screenshot.notFound");
  }
});

test("no URL is given for a bad text or an app that is deleted or does not exist", async ({ tools, target: { id } }) => {
  await tools.refused("admin_upload_release", { id, version: "" }, "version.length");
  await tools.refused("admin_upload_release", { id, version: "1.0", releaseDate: "soon" }, "releaseDate.invalid");
  await tools.refused("admin_upload_release", { id, version: "1.0", changelog: "\t" }, "changelog.invalidCharacters");
  const late = await releaseUrl(tools, id, "1.0");
  await markAppDeleted(id);
  for (const app of [id, "zzzzzz", "not-an-id"]) {
    await tools.refused("admin_upload_release", { id: app, version: "1.0" }, "app.notFound");
    await tools.refused("admin_upload_screenshot", { id: app, slot: 1 }, "app.notFound");
    await tools.refused("admin_delete_screenshot", { id: app, slot: 1 }, "app.notFound");
  }
  expect(await postZip(late)).toEqual({ status: 404, body: { error: { code: "app.notFound" } } });
});

test("a URL stops working when its user is no longer an admin or is disabled, or its client is disconnected", async ({
  tools,
  admin,
  target: { id },
}) => {
  const urls = [await releaseUrl(tools, id, "1.0"), await releaseUrl(tools, id, "1.0"), await releaseUrl(tools, id, "1.0")];
  const shot = (await tools.ok<UploadUrl>("admin_upload_screenshot", { id, slot: 1 })).url;
  await setUserAdmin(admin.id, false);
  expect(await postZip(urls[0])).toEqual(BAD_TICKET);
  expect(await post(shot, readyNxi(256), "shot.nxi")).toEqual(BAD_TICKET);
  await setUserAdmin(admin.id, true);
  expect(await postZip(urls[0]), "used up by the refusal").toEqual(BAD_TICKET);

  await setUserDisabled(admin.id, true);
  expect(await postZip(urls[1])).toEqual(BAD_TICKET);
  await setUserDisabled(admin.id, false);
  const [grant] = await grantRowsOfClient(tools.clientId);
  await markGrantDeleted(grant.id);
  expect(await postZip(urls[2])).toEqual(BAD_TICKET);
  expect(await releaseRow(id, 1)).toBeUndefined();
  expect(await screenshotRows(id)).toEqual([]);
});

test("a URL gives 403 while the admin has not accepted new terms", async ({ tools, target: { id } }) => {
  const snapshot = await termsSnapshot();
  try {
    const url = await releaseUrl(tools, id, "1.0");
    await insertLiveTerms("New", "<p>New</p>");
    expect(await postZip(url)).toEqual({ status: 403, body: { error: { code: "api.termsNotAccepted" } } });
    expect(await releaseRow(id, 1)).toBeUndefined();
  } finally {
    await restoreTerms(snapshot);
  }
});

test("the URLs of /mcp and /mcp/admin do not cross", async ({ tools, admin, people, target: { id } }) => {
  const own = await people.app(admin, "Own");
  const { accessToken } = await connectMcpClient(admin.page, uniqueClient("publisher"), { resource: MCP_URL });
  const called = await admin.page.request.post(MCP_URL, {
    headers: { Accept: "application/json, text/event-stream", Authorization: `Bearer ${accessToken}` },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "upload_release", arguments: { id: own, version: "1.0" } } },
  });
  const line = (await called.text()).split("\n").find((one) => one.startsWith("data: ")) ?? "";
  const { result } = JSON.parse(line.slice("data: ".length)) as { result: { content: { text: string }[] } };
  const publisher = (JSON.parse(result.content[0].text) as UploadUrl).url;
  expect(publisher).toMatch(new RegExp(`^${ORIGIN}/upload/[A-Za-z0-9_-]{43}$`));
  const forAdmin = await releaseUrl(tools, id, "1.0");

  expect(await postZip(publisher.replace("/upload/", "/upload/admin/"))).toEqual(BAD_TICKET);
  expect(await postZip(forAdmin.replace("/upload/admin/", "/upload/"))).toEqual(BAD_TICKET);
  expect(await releaseRow(own, 1)).toBeUndefined();
  expect(await releaseRow(id, 1)).toBeUndefined();
  // Each still works at its own address.
  expect(await postZip(publisher)).toMatchObject({ status: 201 });
  expect(await postZip(forAdmin)).toMatchObject({ status: 201 });
});

test("disconnecting one client leaves the URLs of another", async ({ tools, admin, target: { id } }) => {
  const second = await connectAdminTools(admin.page, "second");
  try {
    const url = await releaseUrl(second, id, "1.0");
    const [grant] = await grantRowsOfClient(tools.clientId);
    await markGrantDeleted(grant.id);
    expect(await postZip(url)).toMatchObject({ status: 201 });
  } finally {
    await second.client.close();
  }
});
