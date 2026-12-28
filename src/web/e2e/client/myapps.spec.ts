import { expect, test } from "@playwright/test";
import {
  backdateSaves,
  disableTestUser,
  insertAlias,
  insertApp,
  insertNbnAccount,
  insertRelease,
  insertUser,
  nbnAccountOf,
  removeTestUser,
  savedState,
  setReleaseDepends,
  userByUsername,
} from "../support/db";
import { Next, startNbnid } from "../support/nbnid";
import { clickHydrated } from "../support/pages";
import { accounts } from "../support/settings";

const DONE = { error: null, nonce: "", removed: [], missing: [] };
const failed = (error: string) => ({ ...DONE, error });

let nbnid: Awaited<ReturnType<typeof startNbnid>>;
let next: Next;

test.beforeEach(async () => {
  nbnid = await startNbnid();
  next = await Next.connect();
});

test.afterEach(async () => {
  next.close();
  await nbnid.close();
});

test("a Next that logs in and the website share one My Apps list, and a removal survives the backfill", async ({ page }) => {
  const client = await userByUsername(accounts.client.username);
  const other = await insertUser(`e2emy${Date.now().toString(36)}`.slice(0, 16));
  try {
    const [solo, group, part, self, saved] = await Promise.all(
      ["Solo", "Group", "Part", "Self", "Saved"].map(async (name) => {
        const id = await insertApp(other, `E2E My ${name}`);
        await insertRelease(id, 1, "1.0");
        return id;
      }),
    );
    await setReleaseDepends(group, 1, [part]);
    await insertAlias("spun", self);
    const state = (id: string) => savedState(client.id, id);
    const save = (id: string) => page.getByTestId(`save-${id}`);
    const onMy = (id: string) => page.getByTestId(`catalogue-app-${id}`);

    for (const id of [solo, saved]) {
      await page.goto(`/catalogue/${id}`);
      await clickHydrated(save(id));
      await expect(save(id)).toHaveAttribute("aria-pressed", "true");
    }
    await page.goto(`/catalogue/${solo}`);
    await clickHydrated(save(solo));
    await expect(save(solo)).toHaveAttribute("aria-pressed", "false");

    expect(await next.send("SPSYNC")).toEqual(failed("NotLoggedIn_ERROR"));
    nbnid.sub = await nbnAccountOf(client.id);
    expect(await next.logIn()).toEqual(DONE);
    expect(await next.send(`SPHAVE ${solo} ${group} not-an-id`)).toEqual(DONE);
    expect(await next.send(`SPHAVE ${part} ${self}`)).toEqual(DONE);
    expect(await state(group), "nothing changes before SPSYNC").toBeNull();
    expect(await next.send("SPSYNC")).toEqual({ ...DONE, removed: [solo], missing: [saved] });
    expect([await state(solo), await state(group), await state(part), await state(self)]).toEqual([
      "removed",
      "saved",
      null,
      null,
    ]);

    await page.goto("/me/apps");
    await expect(onMy(group)).toBeVisible();
    await expect(onMy(solo)).toHaveCount(0);

    // An undo goes to the top, from the Next and from the website.
    const order = () =>
      page
        .getByTestId(/^catalogue-app-/)
        .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-testid")?.replace("catalogue-app-", "")));
    await backdateSaves(client.id);
    expect(await next.send(`SPADD ${solo}`)).toEqual(DONE);
    await page.goto("/me/apps");
    await expect(onMy(solo)).toBeVisible();
    expect((await order())[0]).toBe(solo);

    expect(await next.send(`SPSTOP ${group}`)).toEqual(DONE);
    expect(await state(group)).toBe("removed");
    await page.goto(`/catalogue/${group}`);
    await expect(save(group)).toHaveAttribute("aria-pressed", "false");
    await backdateSaves(client.id);
    await clickHydrated(save(group));
    await expect(save(group)).toHaveAttribute("aria-pressed", "true");
    await page.goto("/me/apps");
    await expect(onMy(group)).toBeVisible();
    expect((await order())[0]).toBe(group);

    expect(await next.send(`SPHAVE ${group} ${solo} ${saved}`)).toEqual(DONE);
    expect(await next.send("SPSYNC")).toEqual(DONE);
  } finally {
    await removeTestUser(other);
  }
});

test("a wrong signature is refused; an account with no SPUN user, or a disabled one, is not logged in", async () => {
  expect(await next.logIn(true)).toEqual(failed("LoginRefused_ERROR"));
  const user = await insertUser(`e2eoff${Date.now().toString(36)}`.slice(0, 16));
  try {
    nbnid.sub = `e2e-${user}`;
    expect(await next.logIn()).toEqual(failed("LoginUnavailable_ERROR"));
    await insertNbnAccount(user, nbnid.sub);
    expect(await next.logIn()).toEqual(DONE);
    nbnid.sub = nbnid.sub.toUpperCase();
    expect(await next.logIn(), "the id of another account").toEqual(failed("LoginUnavailable_ERROR"));
    nbnid.sub = `e2e-${user}`;
    await disableTestUser(user);
    const again = await Next.connect();
    expect(await again.logIn()).toEqual(failed("LoginUnavailable_ERROR"));
    expect(await again.send("SPSYNC")).toEqual(failed("NotLoggedIn_ERROR"));
    again.close();
  } finally {
    await removeTestUser(user);
  }
});
