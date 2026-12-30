import { motdRows } from "../support/db";
import { changeMotd, newMotd, submitMotd, test, unpublishMotd } from "../support/motd";
import { expect, waitForHydration } from "../support/pages";
import { settings } from "../support/settings";

test("a draft becomes public, an edit keeps its serial and time, and it can leave and come back", async ({ page }) => {
  await page.goto("/admin/motd");
  await expect(page.getByTestId("motd-none")).toBeVisible();

  const id = await newMotd(page, "First\nline two", "save");
  const row = page.getByTestId(`motd-${id}`);
  const state = row.getByTestId("motd-state");
  await expect(state).toHaveAttribute("data-state", "draft");
  expect(await motdRows()).toEqual([{ id, serial: null, text: "First\nline two", published: 0, published_at: null }]);

  await row.click();
  await expect(page).toHaveURL(new RegExp(`/admin/motd/${id}$`));
  await expect(page.getByTestId("motd-unpublish")).toHaveCount(0);
  await submitMotd(page, null, "publish");
  await expect(state).toHaveAttribute("data-state", "public");
  const [published] = await motdRows();
  expect(published).toMatchObject({ serial: 1, published: 1 });
  expect(published.published_at).not.toBeNull();

  await changeMotd(page, id, "Changed", "save");
  expect(await motdRows()).toEqual([{ ...published, text: "Changed" }]);

  await unpublishMotd(page, id);
  await expect(state).toHaveAttribute("data-state", "notPublic");
  expect(await motdRows()).toEqual([{ ...published, text: "Changed", published: 0 }]);

  await changeMotd(page, id, "Again", "publish");
  await expect(state).toHaveAttribute("data-state", "public");
  expect(await motdRows()).toEqual([{ ...published, text: "Again" }]);
});

test("the list has the drafts, then the others by serial, newest first", async ({ page }) => {
  const older = await newMotd(page, "Older draft", "save");
  const one = await newMotd(page, "One", "publish");
  const draft = await newMotd(page, "Draft", "save");
  await changeMotd(page, older, null, "publish");
  const ids = await page
    .getByTestId("motd-list")
    .getByTestId(/^motd-\d+$/)
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-testid")));
  expect(ids).toEqual([draft, older, one].map((id) => `motd-${id}`));
});

test("a character the client cannot show, and an empty message, are refused, and the text stays", async ({ page }) => {
  await page.goto("/admin/motd/new");
  await submitMotd(page, "10 € ^", "publish");
  await expect(page.getByTestId("form-error")).toHaveAttribute("data-error", "motd.invalidCharacters");
  await expect(page.getByTestId("motd-text")).toHaveValue("10 € ^");
  await submitMotd(page, "", "save");
  await expect(page.getByTestId("form-error")).toHaveAttribute("data-error", "motd.length");
  expect(await motdRows()).toEqual([]);
});

test("two publishes at the same time get different serials", async ({ page, context }) => {
  const ids = [await newMotd(page, "A", "save"), await newMotd(page, "B", "save")];
  const other = await context.newPage();
  await Promise.all([changeMotd(page, ids[0], null, "publish"), changeMotd(other, ids[1], null, "publish")]);
  expect((await motdRows()).map((row) => row.serial).sort()).toEqual([1, 2]);
});

test("an id that does not exist gives 404", async ({ page }) => {
  for (const id of ["999999", "x", "01"]) {
    expect((await page.goto(`/admin/motd/${id}`))?.status(), id).toBe(404);
  }
});

const THEMES = [
  { "SPUN-theme": "spun", "SPUN-mode": "smooth" },
  { "SPUN-theme": "spun", "SPUN-mode": "crunchy" },
  { "SPUN-theme": "nbn", "NBN-theme": "light" },
  { "SPUN-theme": "nbn", "NBN-theme": "dark" },
];

for (const cookies of THEMES) {
  test(`the preview wraps at 56 columns in the pixel font: ${Object.values(cookies).join(" ")}`, async ({
    page,
    context,
  }) => {
    await context.addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: settings.baseUrl })));
    await page.goto("/admin/motd/new");
    await expect(page.locator("html")).toHaveAttribute("data-theme", cookies["SPUN-theme"]);
    await waitForHydration(page.getByTestId("motd-text"));
    const top = `╔${"═".repeat(54)}╗`;
    const words = `${"word ".repeat(11)}words`;
    await page.getByTestId("motd-text").fill(`${top}\n║ ↑£©½\n\n${words}`);
    const lines = page.getByTestId("motd-preview").locator("> div");
    await expect(lines).toHaveText([top, "║ ↑£©½", "", "word ".repeat(11).trim(), "words"], { useInnerText: true });

    const shown = await page.getByTestId("motd-preview").evaluate(async (preview) => {
      const style = getComputedStyle(preview);
      const fonts = await document.fonts.load(style.font, "╔");
      const boxes = [...preview.children].map((line) => {
        const range = document.createRange();
        range.selectNodeContents(line);
        return { line: line.getBoundingClientRect(), text: range.getBoundingClientRect() };
      });
      return {
        fonts: fonts.length,
        colours: [style.color, style.backgroundColor],
        // The glyphs fill the whole line, so the lines of a box join.
        heights: boxes.slice(0, 2).map(({ line, text }) => [line.height, text.height]),
        gaps: boxes.slice(1).map(({ line }, i) => line.top - boxes[i].line.bottom),
        width: boxes[0].text.width,
        scrolls: preview.scrollWidth > preview.clientWidth,
      };
    });
    expect(shown).toEqual({
      fonts: 1,
      colours: ["rgb(0, 0, 0)", "rgb(255, 255, 255)"],
      heights: [
        [16, 16],
        [16, 16],
      ],
      gaps: [0, 0, 0, 0],
      width: 448,
      scrolls: false,
    });
  });
}
