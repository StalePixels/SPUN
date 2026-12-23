import { insertApp, insertDownloadDays, insertRelease, insertUser, markAppDeleted, removeTestUser } from "../support/db";
import { expect, test, uniqueTitle, waitForHydration } from "../support/pages";

test("an admin sees the downloads of every publisher's apps, deleted ones too", async ({ page }) => {
  const stamp = Date.now().toString(36).slice(-8);
  const users = [await insertUser(`e2ea${stamp}`), await insertUser(`e2eb${stamp}`)];
  try {
    const live = await insertApp(users[0], uniqueTitle("Stats live"));
    const gone = await insertApp(users[1], uniqueTitle("Stats gone"));
    await insertRelease(live, 1, "1.0");
    await insertRelease(live, 2, "2.0");
    await insertRelease(gone, 1, "1.0");
    await markAppDeleted(gone);
    await insertDownloadDays([
      { appId: live, serial: 1, daysAgo: 0, downloads: 2 },
      { appId: live, serial: 2, daysAgo: 1, downloads: 3 },
      { appId: gone, serial: 1, daysAgo: 1, downloads: 4 },
    ]);

    await page.goto("/admin");
    await page.getByTestId("admin-link-downloads").click();
    await expect(page).toHaveURL(/\/admin\/downloads$/);
    await expect(page.getByTestId(`stats-total-${live}`)).toHaveText("5");
    await expect(page.getByTestId(`stats-total-${gone}`)).toHaveText("4");

    await waitForHydration(page.getByTestId("downloads-app"));
    await page.getByTestId("downloads-app").selectOption(live);
    await expect(page).toHaveURL(new RegExp(`app=${live}`));
    await expect(page.getByTestId("stats-row")).toHaveCount(2);
    await expect(page.getByTestId("stats-total-1.0")).toHaveText("2");
    await expect(page.getByTestId("stats-total-2.0")).toHaveText("3");
  } finally {
    for (const id of users) {
      await removeTestUser(id);
    }
  }
});
