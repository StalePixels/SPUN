# Publishing on SPUN

This page is for people who publish software for the ZX Spectrum Next on SPUN. A publisher makes an app, uploads releases of it as zip files, and adds screenshots. People then find the app in the catalogue, on the web site and in `.spun` on the Next.

## Account and username

You log in with your NBN:ID account. SPUN has no passwords of its own.

The first time you log in, SPUN asks you to choose a username and, if there are terms and conditions, to accept them. You cannot publish before you have done both.

- A username has 8 to 16 characters: letters, digits, `-` and `_`.
- Two usernames that differ only in letter case count as the same name.
- A username is permanent. Only a site admin can rename you, and a rename changes the download paths of all your apps, so ask an admin only when you must.

When the terms and conditions change, you must accept the new version before you can use your account again.

Your account page is `/me`. It shows your username, your email address and how many apps you have of the number you may have.

## Apps

An app is the thing people install. It has a title, a description, tags, categories, a suggested install directory and, if it needs one, a minimum core version. Make one under "New app" in `/publish`. Its page has tabs: Releases, Dependencies, Screenshots, Details (the fields below) and Delete.

`/publish` lists your apps. Search by part of a title, or by an exact app id or alias, and filter by category and visibility. The filters work together and stay in the URL.

- Title: 1 to 32 characters, printable ASCII.
- Description: up to 256 characters, printable ASCII. It can be empty.
- Tags: optional. Any words that help people find the app, for example `#rts #2-player`. Put a space, a comma or a new line between tags; the `#` is optional. A tag can have letters, digits and `-`, and SPUN stores it in lowercase. All the tags together can have up to 256 characters, with a `#` for each tag and the spaces between them. A change is live when you save it, with no new release.
- Categories: at least one. Some categories have sub-categories. An app in a sub-category also shows in the category above it. When you tick a sub-category, the form ticks and locks the one above it.
- Install directory: where `.spun` offers to install the app on the Next. It starts as a suggestion from the categories and the title. You can type your own, up to 64 characters. It cannot have a drive letter, `.` or `..`, or be `/`, or be in `/nextzxos`, `/sys`, `/dot` or `/machines`. The person who installs can choose another directory.
- Minimum core version: optional. The oldest Next core that the app runs on, as `major.minor.sub`, for example `3.01.10`. The major and minor numbers go from 0 to 15, and the sub number from 0 to 255. Empty means any core.

SPUN gives each app an id of six lowercase letters and digits, such as `abc123`. People use the id with `.spun get`. An admin can also give an app an alias, a short name that works in its place.

Each user may publish a limited number of apps. The limit is on your account page. An admin sets it. If you have reached it, "New app" says so.

- Visibility: listed, unlisted or secret. A listed app is in the catalogue lists and search, on the web and on the Next. An unlisted app is in neither, but you find it in the web search, and other publishers find it in the dependency picker. Use it for the parts of a large app: the main app is listed, and its parts are unlisted apps that it depends on. A secret app is in neither, and only you find it in the web search and the dependency picker. Other publishers can pick it only if they know its exact id or alias.
- In every state, a direct link works: the app's page, downloads, `.spun get` with its id or alias, and installs as a dependency.

The catalogue lists an app only when it has at least one release that is out: its release date has passed, and it is not deleted.

## Releases

A release is one zip file with a version. Open your app in `/publish` and use "Upload a release" on the Releases tab.

- Version: 1 to 16 characters from letters, digits and `_ . , # -`. No spaces. For example `1.1-beta`.
- Zip file: up to 4 MB, or up to your own limit when an admin has set one for your account. The form shows your limit. The files in the zip add up to at most 16 MB when unpacked.
- Changelog: optional, up to 1024 characters of printable ASCII and line breaks.
- Release date: optional, a date and time in the time zone of your computer, which the form names. Leave it empty to release now. For an old version, enter its original date. With a date in the future, the release comes out at that moment.

The site checks the zip on upload and refuses it if it breaks a rule. The error message names the file or the rule that failed. The guide at `/publish/docs` tells you how to make the zip: its layout, the macOS files to leave out, and dot commands. Log in to see it.

What the site does with a release:

- Each release gets a serial number, starting at 1. SPUN offers the release with the highest serial that is out.
- Until its release date, a release shows only to you, in `/publish`, and to admins. If it is the first release of the app, the app is not public until then. If it is an update, everyone gets the release before it. The zip is in public storage from the upload, so someone who guesses its address can download it.
- While a release waits for its date, a new release cannot come out before it. Give the new one the same date or a later one, or delete the one that waits. This includes "Republish".
- A version can be used once per app, with letter case ignored. This includes the versions of deleted releases.
- A release cannot be changed after the upload, except for its changelog, and its release date until it is out. "Release date" on its page moves it, and an empty date puts it out now. To fix a zip, upload a new release with a new version.
- Deleting a release takes it out of the catalogue and out of the downloads. The site keeps the file, so an admin can restore the release. You cannot restore a release yourself; ask an admin.

"Republish" makes a new release from the zip of the latest release that is not deleted. It asks for a new version and a changelog, and the release comes out at once. Use it to send out a change to the dependencies without a new zip.

You can upload 20 files an hour, releases and screenshots together, or your own number when an admin has set one for your account. This includes uploads and republishes through the API.

### Dot commands

A file at the root of the zip with a name ending `.dot` is a dot command. After the Next unpacks the app, `.spun` moves it to `C:/dot/` without the extension. Admins keep a list of reserved dot command names, such as `ls` and `spun`. The site refuses a zip with a dot command of a reserved name. If your app needs one, ask an admin to give the app an override for that name.

### Cores

A folder at the root of the zip with a name ending `.core` is a core. When the Next unpacks the app, `.spun` puts what is in that folder in `/machines/` on the drive the app installs to, in a folder named without the extension: `MyCore.core/core.bit` goes to `/machines/MyCore/core.bit`. Admins keep a list of reserved core names, such as `next`. The site refuses a zip with a core of a reserved name. If your app needs one, ask an admin to give the app an override for that name.

The site refuses a zip with only dot commands and cores at its root: `.spun` moves all of them out, which leaves the app's own directory empty.

### Dependencies

An app can depend on other apps on SPUN, yours or another publisher's. Before `.spun` installs or updates your app, it installs each dependency that is not installed, and updates each one that has a newer release. It does the same for the dependencies of a dependency. An app with no files of its own and only dependencies works as a group: one install gets them all. Give such an app a small zip, for example a text file that says what the group holds.

Choose the dependencies on the Dependencies tab of your app's page. Pick from your other apps, or search for a public app of any publisher by its title, description, tags, id or alias, then save. A search by title, description or tags finds listed and unlisted apps, and all your own apps. An exact id or alias finds any public app. A dependency with no suggested install directory goes to the directory of the app that lists it. An app cannot depend on itself or on a deleted app. An app can have up to 255 dependencies.

Set the minimum core version of your app on the Details tab of its page. `.spun` does not install any apps that depend on a newer core. An app that lists yours as a dependency depends on the minimum core version of yours too.

Each release keeps the dependencies that the app has when you upload it, and they never change after that. A change to the list reaches the Next only with your next release. To send out a change without a new zip, use "Republish".

## Screenshots

An app has five screenshot slots, on the Screenshots tab. Slot 1 is the main screenshot, shown in lists.

- Upload a PNG, JPEG, GIF or WebP image, or an NXI file. The file can be up to 16 MB, and an image up to 4 megapixels. A screenshot needs no more than 320x256.
- The site converts an image to the NXI format that the Next uses, and keeps a PNG copy for the web site. The site checks an NXI file and keeps it as it is. It must be 49,664 bytes (256x192) or 82,432 bytes (320x256), with its palette first.
- "Replace" overwrites the slot. "Clear" empties it. Neither can be undone.

## Download statistics

"Downloads" in `/publish` charts the downloads per day of your apps. Choose all your apps or one of them, and the number of days. One app is shown by version. Days are in UTC.

A download counts when a Next has received the whole zip. An update counts as an install does. Downloads from the web site do not count.

## Deleting an app

"Delete app", on the Delete tab, takes the app and all its releases and screenshots out of the catalogue. The site keeps the files, so an admin can restore the app. The app id is never used again, by you or by anyone else. An app you deleted does not count against your app limit.

## API keys and the API

Everything you can do with your apps on the site, you can also do through the API. A script or an AI agent can then publish for you.

- Make a key on the API keys tab of your account page, `/me/keys`. You need a username first. The site shows the key once. Keep it secret: anyone who has it can act as you. Delete a key on the same page and it stops working at once.
- The site describes the API at `/api.md`: how to sign a request, every call, its fields and its error codes.
- A key stops working if an admin disables your account, or if the current terms and conditions have not been accepted. Accept them on the web, at `/terms`.
- The API has rate limits, listed in `/api.md`.

The repository has a ready-made skill for AI agents in `skills/spun-publish`.

### MCP clients

The site is also an MCP server, with a tool for each API call. To connect an MCP client, such as an AI agent, give it the URL `https://spun.nextbestnetwork.com/mcp`. The client opens the site in your browser: log in, check the client's name, and click Allow. You need a username, and you must have accepted the current terms and conditions.

A connected client can do all that an API key can. The API keys tab, `/me/keys`, lists each connected client under MCP clients. Disconnect a client there and it stops working at once.

## Error codes

The site shows an error in words. Each error also has a code, in the form `area.problem`, such as `file.macFiles` or `version.taken`. The API returns the code in its answer. The words for each code are in `src/web/src/lib/messages.ts`, and the list of codes is in `src/web/src/lib/problems.ts`.

Two codes need an action from outside the form:

- `app.limitReached`: you have as many apps as your limit allows. Delete an app you do not need, or ask an admin to raise the limit.
- `upload.tooMany`: you made too many uploads this hour. The answer says how long to wait.
