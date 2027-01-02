# Changelog

## WIP

### CMS

- Admins can connect an agent to the admin area: an MCP server at
  `/mcp/admin`, with tools for users, apps, releases and the rest of
  `/admin`. Only the web pages can make a user an admin.
- `/me/keys` marks the MCP clients that have admin access.
- An allowed IP address has no request or upload limits for anyone who works
  from there. Before, the limits of each API key, MCP client and user stayed.

## 1.0.1 - 20261231

### `.spun`

- Fixed Auto in the install queue, which installed apps again when they were
  already up to date. It now skips them.

## 1.0.0 - 20261231

### CMS

- The save buttons are now "Save to My Apps" and "Remove from My Apps".
- SPUN remembers the apps you removed from My Apps.
- The catalogue and the app pages show the app id, in place of the
  download count.
- Publishers can give an app tags. Search finds them, also several at once:
  `#2 #rts`. Tags are also in the API and MCP.
- Categories can have sub-categories. The catalogue links to them when you
  open the category, and only to those with apps. An app in a sub-category is in
  the category above it too, and the form shows that. The catalogue can hide
  a sub-category.
- A release date has a time and can be in the future. The release, or a new
  app, comes out at that moment. Until then, its publisher can move the date,
  and no newer release of the app can come out before it.
- Forms with a time name the time zone they use, with its offset.
- Admins can publish a message of the day for the `.spun` browser.
- Admins can allow or deny IP addresses and networks for good, and see which
  addresses the rate limits refuse.
- A link to an app shows its screenshot and title on other sites.
- The text of the featured app goes around its screenshot.
- The SPUN theme has two modes, Smooth and Crunchy. Crunchy has the pixel
  font of the Next everywhere. Smooth has a smooth font for the text.

### SPUNServer

- A Next with an NBN:ID key can log in: new commands `SPAUTH` and
  `SPSIGN`.
- New commands for My Apps: `SPHAVE`, `SPSYNC`, `SPADD` and `SPSTOP`.
- `SPFIND` and `SPCAT` search the tags too, so every released `.spun` can
  search for tags.
- `SPINFO` sends the tags, and `SPCATS` the parent of a sub-category. A
  sub-category with no apps is not in the list.
- New commands for the message of the day: `SPVARS` and `SPMOTD`.
- The IP addresses that admins allow have no connection or login limit, and
  those they deny are disconnected.

### `.spun`

- Logs in with the key of `.nbnid`, when the Next has one.
- Log In on the browser's title bar pairs the Next with your account and
  logs in.
- Installing an app adds it to My Apps. Installed apps are added too.
- Asks to install the apps in My Apps that are not on this Next: Yes
  with the questions of each app, No, or Auto for all without questions.
- Stops updates of an app: Stop, in Advanced on its page.
- Shows a new message of the day once, when the browser starts. MOTD on the
  title bar shows it again, and the earlier ones.
- Install queue: Queue on an app's page adds it, Unqueue takes it out, and
  Queue on the list installs all of them, one by one or, with Auto, without
  questions.
- BREAK stops the installs of the saved apps and of the queue, after the app
  in progress. It says so at once, while you hold the key. The apps that are
  left stay in the queue.
- Cancel in the question for the install directory.
- `.spun update` with many installed apps is much faster.
- Fixed pictures and downloads that stopped with "Timed out waiting for byte"
  when `.spun` had been idle for ten minutes.
- Fixed updates and reinstalls that stopped with an error when the app's
  install directory was missing. The directory is made again.
- The key hints on an app's page are hidden during an install, and its
  buttons too when more than one app installs.

## 0.9.10 - 20261230

### `.spun`

- After `.spun` updates itself, the new one starts at once and does the
  command you typed.
- When `.spun` updates or repairs itself, the apps it depends on are
  installed too. If one cannot be installed, `.spun` updates all the same.

## 0.9.9 - 20261225

### CMS

- The publisher's list of apps has search and filters, also in the API
  and MCP.

## 0.9.8 - 20261224

### `.spun`

- Fixed installs from page 2 and later of the list, which stopped with
  "App has no release".

## 0.9.7 - 20261223

### CMS

- Charts of downloads per day, for publishers and admins.
- The admin list of apps has search, filters and pages.

## 0.9.6 - 20261215

### `.spun`

- A Mega Drive pad moves the pointer in steps of half a character; B
  and C click.
- The release list on an app's page has a scrollbar when it has more
  releases than it can show. Its arrows scroll the list.

## 0.9.5 - 20261212

### CMS

- A zip with only dot commands and cores at its root is refused.

### `.spun`

- Fixed a hang while unzipping some large files.

## 0.9.4 - 20261202

### CMS

- Apps can include FPGA cores.
- New category: FPGA Cores.
- New admin page: Reserved names.

### `.spun`

- Installs FPGA cores.
- Apps no longer install to the RAM disk or to any other +3DOS drive,
  from the file browser or from an install directory in the list of
  installed apps.
- An install with dependencies no longer blanks the screen before
  each package.

## 0.9.3 - 20261128

### CMS

- Apps with releases on the same date list the newest upload first.

### `.spun`

- On the command line, each file of an unzip has a line of its own.
- On the command line, the app's title comes before its unzip, after
  "Unzipping". In the browser, the progress line starts with the app's
  title.
- The browser's list shows the release date in place of the download
  count, and a checkmark on installed apps.
- A crash while `.spun` saves its list of installed apps no longer loses
  the list.
- Spun detects when it's not installed correctly, or the catalogue is
  corrupted, and automatically repairs itself.

## 0.9.2 - 20261123

### `.spun`

- `.spun` can be built with its own name, server, port and colour.
- Apps that depend on a newer Next core do not install. `update` skips
  them with a warning.
- Download and unzip show their progress.
- The browser hides its buttons while a download or unzip runs.
- `get` and `update` no longer stop at `scroll?`.
- `.spun` sends the ESP's AT firmware version to the server.
- `.spun` waits up to 10 seconds for each reply from the server, not
  0.4 seconds, before "Timeout awaiting byte".

### SPUNServer

- `SPLIST`, `SPCAT` and `SPFIND` show listed apps only.
- `SPINFO` sends an app's minimum core version.
- An unknown command no longer closes the session.
- A command line with a control character closes the session.
- The log is JSON lines.
- `LOG espat` records the ESP's AT firmware version.

### CMS

- The `spun` theme colour can match a `.spun` build.
- The app page has tabs.
- Dependencies are chosen from a list or a search.
- The API and MCP have the dependency search:
  `GET /api/apps/{id}/depends/search` and `search_depends`.
- Apps are listed, unlisted or secret.
- A logged-in user's search also finds their own unlisted and secret apps.
- Publishers set the minimum core version of their apps.
- The per-address rate limits find the real client address behind more
  than one proxy.
- An admin can give a user a zip size limit of their own, from 5 to 80 MB.
- A `file.tooLarge` error gives the limit in bytes in `max`.
- `API_RELEASE_BODY_MAX`, when set, is the largest release body for every
  user. Unset, each user's limit is their zip limit plus 64 KB.

## 0.9.1 - 20261117

### `.spun`

- `.spun` makes `C:/tmp` when the SD card does not have it. Downloads and
  the screenshot cache are in `C:/tmp`, so without it a get, an update and
  the screenshots failed.

## 0.9.0 - 20261116

### `.spun`

- Apps can depend on other apps. `get` and `update` install each
  dependency that is missing or out of date first, then the app.
- A dependency with no suggested install directory goes into the
  directory of the app that needs it.
- Overwrite "All" covers every dependency of an install, and every app in
  an `update`. Cancel stops the whole install, or the whole `update`.
  Apps installed before the Cancel stay installed.
- A dependency that is no longer on SPUN gives a warning, and the install
  goes on without it.

### SPUNServer

- `SPINFO` sends the number of dependencies of the latest release.
- New command `SPDEPS <id> <serial>` lists the dependencies of a release.
  A `.spun` with dependencies needs a server that has it.
- `LOG baddep=<id>` records a dependency that `.spun` could not find.

### CMS

- Publishers set an app's dependencies on the app page or with
  `PUT /api/apps/{id}/depends`. Each release keeps the list as it was
  when the release was published, so a change reaches the Next with the
  next release.
- Republish makes a new release from the last zip, with a new version and
  changelog, on the app page or with `POST /api/apps/{id}/republish`.
- Admins can edit an app's dependencies, and see which apps need it.
- MCP server at `/mcp`, with a tool for each API call. An MCP client
  connects with the URL and logs in with OAuth on the site, as the
  publisher who allows it.
- `/me/keys` lists the connected MCP clients, and a publisher can
  disconnect each one there.
- The MCP upload tools give a one-time URL. The agent sends the zip or
  the screenshot to it, for example with `curl`.
- The Download button on an app page first shows the line to type on
  the Next to get the app with `.spun`. The zip is still a button there,
  and a tick box stops the message for that browser.

## 0.8.3 - 20261106

### `.spun`

- `.spun` now ensures it's up to date before doing anyting else.

### CMS

- Newest releases now come first in the catalogue, same as in `.spun`.
  Searches still sort by title.
- Forms keep what you typed when validation fails.
- Line breaks are allowed in app descriptions, from the form or the API,
  and each one counts as a single character.

## 0.8.2 - 20261026

### `.spun`

- Filter the browser by category, as on the website: Category (key C)
  lists the categories, and a search then looks only in the chosen one.
  "All" removes the filter.
- BREAK closes the search box. Before, it typed a space.
- The mouse pointer hides when you press a key, and comes back when the
  mouse moves.
- Buttons that do nothing on the current screen are grey, such as Prev on
  the first page, and their keys and clicks do nothing.
- A click works in the search box once the mouse has moved: it closes the
  box and acts on what you clicked.

### SPUNServer

- New commands for the category filter: `SPCATS [page]` lists the
  categories, and `SPCAT <slug> <page> [text]` lists or searches the apps
  in one category. A `.spun` with the category filter needs a server that
  has them.

## 0.8.1 - 20261022

### `.spun`

- Apparently it's cool to get AI to speed up your launcher! Steam and
  Epic are 'teh cool kids', and they did it - and I want to be cool, so...
  Sped up downloads >5%, reduce app size by >10%, sped up startup too!
- Cache and reuse screenshots, for 75% faster viewing of something you
  have seen before.
- During installation or upgrades, the app's name and version show under
  `Name:` and `Version:`, and the zip file's name under `File:`. Before,
  `Name:` showed the file name.

### CMS

- The version, date and download count in the catalogue list are in
  smaller text, so they fit better.
- Screenshot CRC32s now generated at time of upload.

## 0.8.0 - 20261013

### `.spun`

- New look for the question boxes in the GUI (install, overwrite, updates).
  They're in the SPUI style now, with the rainbow stripe on the title bar,
  and the shortcut letter on each button has a colour: green to go ahead,
  red to cancel, yellow for a warning.

### CMS

- The suggested install directory now ends in a folder for the app, so
  `Jet Set Willy` in `/games` suggests `/games/jet-set-willy`. The API does
  the same when `installDir` is left out or blank.
- `.spun` draws colour `0xE3` as transparent, so screenshots don't use it
  any more. The CMS swaps it for `0xE7`, a shade greener, in converted
  images and in uploaded NXI files.
- App pages put the app's name in the page title and carry its
  description, so a link shared on a social network gets a proper preview
  card.
- The light/dark menu in the navbar is now a theme menu. The new SPUN
  theme is the default. NextBestNetwork is the other theme, with Light,
  Dark and Auto in its submenu.
- On an app page, the other screenshots are in a 2x2 grid beside the main
  one. Click a screenshot to see it large.

## 0.7.3 - 20261008

### `.spun`

- `.spun -v` shows the version.

### SPUNServer

- The server records only the client details it knows, at the moment only
  the `.spun` version. It ignores other names.

## 0.7.2 - 20261007

### `.spun`

- `.spun` reports its version, so we can see how popular each version is.

### CMS

- Clearer catalogue list: the app title and the publisher no longer run
  together.

## 0.7.1 - 20261006

### The SPUN package

- `spun.bas` is a NextBASIC menu. It browses the catalogue, updates the
  installed apps, installs an app by its id or alias, and opens the guide.
  When `spun.dot` is in its directory, it moves the file to `C:/dot/spun`,
  so a package unzipped by hand installs itself.
- `spun.gde` is a NextGuide introduction to SPUN, its menu and the `.spun`
  command.

### `.spun`

- `-q` (quiet) hides progress and status lines, such as `Opening`,
  `Name`/`Size`, `Installing to`, `Installed` and `No updates`. Questions,
  the results of `find` and `info`, the help text and errors still print.
  In the GUI, `-q` also skips the splash screen.
- `featured` names the app of the current feature on the front page, and
  works wherever an alias does.

### CMS

- The front page has a download link for the SPUN zip, and the line that
  installs SPUN on the Next itself: `.nbnget /dot/spun : ../spun get spun`.
  Neither needs an account.
- The catalogue is at `/catalogue`, a category at `/catalogue/<slug>` and
  an app at `/catalogue/<id>`. The old addresses (`/?q=`, `/<slug>`,
  `/apps/<id>/...` and their `.md` copies) and `/catalog/...` redirect there
  permanently.
- `/get/<id or alias>` redirects to the app's page. The redirect is
  temporary, because an alias can move to another app.
- Categories show as tabs, with "All" first.
- The top bar has a Catalogue link next to SPUN. The My Apps link is gone.
- The publish area has three tabs: your apps (`/publish`), a new app
  (`/publish/new`), and a guide to making a release zip on Linux, macOS and
  Windows (`/publish/docs`).
- The account page has three tabs: your account (`/me`), your saved apps
  (`/me/apps`, was `/my`) and your API keys (`/me/keys`, was `/keys`). The
  old addresses redirect.
- An upload is refused when the zip has macOS files (`__MACOSX/`,
  `.DS_Store`, `._*`, at any depth): `file.macFiles`. It is also refused
  when all its files are inside one top-level directory:
  `file.oneDirectory`.
- A category slug cannot have the form of an app id, 6 lowercase letters
  and digits: `category.appIdForm`. `catalogue`, `catalog` and `get` are
  reserved slugs.
- In API answers, a screenshot's `url` is
  `/catalogue/<id>/screenshots/<slot>`.
- The CMS can mail one admin address on each change to the catalogue: a new
  app or release, an app or release deleted, an app's details or a
  release's changelog edited, a screenshot changed, and a new publisher.
  Each mail names the user who acted and links to the public and admin
  pages. The SMTP settings and the address are in `.env.example`; with no
  `SMTP_HOST` or `ADMIN_NOTIFY_EMAIL`, no mail is sent.
- The front page shows the featured app: its main screenshot, its title, an
  article in Markdown and a link to the app. `/catalogue/featured` redirects
  to the app, and `/index.md` has the feature too. `featured` is a reserved
  alias and category slug.
- Admins write features at `/admin/featured`. A feature can be saved as a
  draft, published now or at a later time, unpublished and deleted. The
  latest live feature is the one shown. The only live feature cannot be
  unpublished or deleted: `feature.lastLive`.
- An app with no screenshot shows a placeholder image in the catalogue and
  on its page.
- Each category has an install directory and a specificity. On the app
  form, the install directory follows the chosen categories until the
  publisher types in it: the directory of the highest specificity, and on a
  tie the longest one. The categories now come before the install
  directory on the form.
- An app's install directory is compulsory: `installDir.missing`. In the
  API, a missing or empty `installDir` gets the directory of the chosen
  categories.
- An admin app page has a revalidate button. It runs the app checks again,
  and the upload checks on the stored zip of each release that is not
  deleted, and shows the result.

## 0.7.0 - 20261004

### Everything

- First public release!
