import { changeMotd, newMotd, test, unpublishMotd } from "../support/motd";
import { expect, todayUtc } from "../support/pages";
import { spunMotd, spunVars } from "../support/spunServer";

// SPVARS and SPMOTD of the e2e SPUNServer, for messages that an admin writes in the CMS.

test("with no public message there is no MOTD", async ({ page }) => {
  expect(await spunVars()).toBe("");
  expect(await spunMotd()).toBe("No MOTD");
  await newMotd(page, "A draft", "save");
  expect(await spunVars()).toBe("");
  expect(await spunMotd()).toBe("No MOTD");
  expect(await spunMotd(1)).toBe("No MOTD");
});

test("an older draft that is published later is the latest message", async ({ page }) => {
  const draft = await newMotd(page, "Older draft", "save");
  await newMotd(page, "One", "publish");
  expect(await spunVars()).toBe("MOTD=1\n");
  const one = await spunMotd();
  expect(one).toMatchObject({ serial: 1, previous: null, next: null, text: "One" });

  await changeMotd(page, draft, null, "publish");
  expect(await spunVars()).toBe("MOTD=2\n");
  expect(await spunMotd()).toMatchObject({ serial: 2, previous: 1, next: null, text: "Older draft" });
  expect(await spunMotd(1)).toMatchObject({ serial: 1, previous: null, next: 2 });
});

test("previous and next go over a message that is not public, and an edit keeps the serial", async ({ page }) => {
  const one = await newMotd(page, "One", "publish");
  const two = await newMotd(page, "Two", "publish");
  const three = await newMotd(page, "Three", "publish");
  await unpublishMotd(page, two);
  expect(await spunMotd(3)).toMatchObject({ previous: 1, next: null });
  expect(await spunMotd(1)).toMatchObject({ previous: null, next: 3 });
  expect(await spunMotd(2)).toBe("No MOTD");

  await changeMotd(page, one, "One, changed", "save");
  expect(await spunMotd(1)).toMatchObject({ serial: 1, text: "One, changed" });
  expect(await spunVars()).toBe("MOTD=3\n");

  await unpublishMotd(page, three);
  expect(await spunVars()).toBe("MOTD=1\n");
  await unpublishMotd(page, one);
  expect(await spunVars()).toBe("");
  expect(await spunMotd()).toBe("No MOTD");
});

test("the text arrives in the client's bytes, with LF, and the date of the first publish", async ({ page }) => {
  const before = todayUtc();
  await newMotd(page, "£5 ↑ ©\n╔═╗ é½░", "publish");
  const got = await spunMotd();
  if (typeof got === "string") throw new Error(`Server said ${got}`);
  expect(got.text).toBe("\x605 \x5e \x7f\n\xc9\xcd\xbb \x82\xab\xb0");
  expect([before, todayUtc()]).toContain(got.date);
});

test("the longest message arrives whole", async ({ page }) => {
  await newMotd(page, "█".repeat(4000), "publish");
  expect(await spunMotd()).toMatchObject({ serial: 1, text: "\xdb".repeat(4000) });
});
