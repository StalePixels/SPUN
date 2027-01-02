# Administering SPUN

This page is for site admins. The admin area is at `/admin`. To host SPUN, see [CMS.md](CMS.md). To publish, see [PUBLISHER.md](PUBLISHER.md).

## Who is an admin

Admin is one flag on a user. There are no lesser levels: an admin can do everything in `/admin`.

- The first user who logs in to a new site becomes an admin. Every later user is a normal user.
- An admin sets or clears the flag on the user's page, `/admin/users/<id>`.
- The last enabled admin cannot lose the flag, be disabled or be deleted. The site refuses with `admin.lastAdmin`. Make another admin first.
- Admin rights apply under `/admin`, and to an MCP client that an admin connected to `/mcp/admin` (see [Connect an agent](#connect-an-agent)). Everywhere else an admin is a normal user: an admin edits only their own apps on the publisher pages, with an API key and with an MCP client on `/mcp`. To change another user's app, use `/admin/apps`.
- For anyone who is not an admin, `/admin` answers 404, not 403. Every admin page, action and data function checks the flag again on its own (`requireAdmin()` in `src/web/src/lib/admin.ts`).
- An admin must also have accepted the current terms and conditions, like any user.


## Connect an agent

An agent can do the work of the admin area for you, through the MCP server at `/mcp/admin`. To connect an MCP client, give it the URL of your site with that path, for example `https://spun.nextbestnetwork.com/mcp/admin`. The client opens the site in your browser. Log in as an admin, check the client's name and click Allow. The page warns you that the client gets admin access to the whole site. For a user who is not an admin, the site answers as if `/mcp/admin` did not exist.

The client acts as you, on every user and every app. It can read and change what you can under `/admin`: settings, users, apps and their names, dependencies, releases and screenshots, categories, reserved names, IP addresses, featured apps, messages of the day and terms, and it can read both statistics. The same rules apply as on the pages, and a tool that changes something keeps what the agent leaves out. To upload a release or a screenshot, the agent gets a URL that works once, for a short time.

Much of this is public the moment the agent does it, and some of it has no restore (see Delete and restore). Tell the agent to ask you before it deletes, disables or publishes.

The client cannot:

- Make a user an admin, or take that right away.
- Enable, disable or delete a user who is an admin. The site refuses with `admin.webOnly`. Use the user's page.
- Deny the IP address that it uses itself.
- Work on `/mcp` as a publisher. A client for your own apps connects to `/mcp`, and that one cannot use `/mcp/admin`.

When new terms go live, the client stops until you accept them at `/terms`.

Usernames, titles, changelogs and other texts come from the publishers, and one can hold a sentence that is written to look like an order to your agent. The server tells the agent not to follow those. Check what the agent wants to do when it says that a text asked for it.

To stop a client, disconnect it on the API keys tab, `/me/keys`, where it has the mark Admin. It stops at once, and so do the upload URLs that it got. Every admin client of a user also stops while that user is disabled or is not an admin.

## Settings

The default app limit is the number of apps a user can publish when the user has no limit of their own. Empty means no limit. A limit of 0 means the user cannot publish. A limit set on a user's page replaces the default for that user.

## Users

`/admin/users` lists every user with the registration date, the number of apps that are not deleted, the user's own app limit and the admin flag. A user who has not chosen a username yet shows as "Not chosen yet".

A user's page shows the email address, the registration date and the status. From it you can:

- Change the app limit, the zip size limit, the request and upload rate limits, and the admin flag.
- Rename the user.
- Disable or enable the user.
- Delete the user.

The zip size limit is the largest release zip the user can upload, in whole MB, from 5 to 80. Without one, the default of 4 MB applies. It applies to the user's uploads in the web form and the API, to an admin upload to one of the user's apps, and to Revalidate on those apps. The 16 MB limit on the unpacked files stays the same for every user. The files in a zip over 16 MB almost always add up to more than 16 MB, so such a zip fails that check.

The request limit is the number of API and MCP requests a minute for each of the user's API keys and each MCP client. The upload rate limit is the number of uploads an hour, releases and screenshots together, from the web forms, the API and MCP. Without them, the defaults apply: `API_KEY_PER_MINUTE` and `UPLOADS_PER_HOUR` in `cms.env`. A user's own number can be higher or lower than the default, and 0 blocks the user. At an allowed IP address neither limit applies, not even 0 (see IP addresses). To block a user everywhere, disable them. The limit of `API_IP_PER_MINUTE` requests a minute from one IP address stays the same for every user, so a request limit above it helps only when the requests come from more than one address.

### Usernames

A username is permanent for the publisher. The publisher cannot change it; only an admin can rename a user. A new name follows the same rules as a chosen one: 8 to 16 characters of letters, digits, `-` and `_`, and not already taken. Letter case does not make a name different.

A rename moves the user's directory in the storage directory. The download paths of the user's apps change, and the old paths stop working.

### Disable

A disabled user cannot log in. Disabling also ends the user's sessions at once and stops the user's API keys.

The user's apps stay public, and Nexts can still install them. "Enable" lets the user log in again.

### Delete

Deleting a user disables the user and deletes all their apps. The apps go to the recycle bin (see below). The user row stays, so the username stays taken.

The site has no "restore user". "Enable" lets the user log in again, but the apps stay deleted until you restore each of them on its own page.

## Apps

`/admin/apps` lists the apps with their title, id, owner, categories, visibility and number of releases, 50 to a page. Search by part of a title, or by an exact app id or alias. Filter by owner, category, visibility and status; the filters work together and stay in the URL. The list starts with live apps only: set the status to see deleted ones. An app's page, `/admin/apps/<id>`, names the owner above its tabs. Each tab has its own URL:

- **Releases** lists the releases. Under the list:
  - **Upload a release** works like the publisher's form, for any app.
  - **Revalidate** runs the checks of an app edit and of a release upload again, on the app and on the stored zip of each release that is not deleted. It reports what fails and changes nothing.
- **Dependencies** has the same picker and checks as the publisher's form. Its list of apps to pick from is the owner's apps, and its search finds the owner's secret apps, as if the owner searched. A change reaches the Next only with the app's next release. Under the picker, **Needed by** lists the apps that list this app as a dependency, deleted ones too. The list shows the dependencies as the publishers set them now, which can differ from those of their latest releases.
- **Screenshots**: add, replace or clear a slot. A deleted app has no Screenshots tab.
- **Details**: title, description, tags, install directory, minimum core version, categories and visibility. The same fields as the publisher's form.
- **Names**: aliases, dot command overrides and core overrides. See below.
- **Owner**: move the app to another user who has a username. The app limit does not apply to a move. The release zips and screenshots move to the new owner's directory, so the download paths change.
- **Delete**, or **Restore** while the app is deleted. See below.

The Releases tab of a deleted app has no upload or revalidate.

A release has its own page, `/admin/apps/<id>/releases/<serial>`. An admin can edit its version, release date and changelog there. A publisher can edit only the changelog. An admin can also delete and restore a release.

### Aliases

An alias is a short name for an app. `.spun get <alias>` works like `.spun get <id>`.

- An alias has 1 to 16 characters from `a-z`, `0-9`, `-` and `_`. The site stores upper case input in lower case.
- An alias cannot be the id of any app, deleted or not, or another alias. `featured` is reserved.
- You can move an alias to another app. Removing an alias deletes it for good, so the name is free to use again.
- If the alias `spun` points to a public app, the home page shows the download of the SPUN client from that app.

### Overrides

An override lets the releases of one app have a dot command or a core with a reserved name (see Reserved names). An override can name any dot command or core name, reserved or not; it has an effect only while the name is reserved. The site stores the name in lower case. A name cannot be empty, cannot have `/` or `\` in it, can have at most 16 characters, and cannot end with a dot or a space.

## Delete and restore

A delete never removes a release zip or a screenshot. It marks the row and moves the files to the recycle bin, `STORAGE_DIR/bin`. See [CMS.md](CMS.md) for the file names.

The recycle bin has no page of its own. Restore an app, a release or a category on its own page. Users, features and terms versions have no restore; an admin can enable a deleted user again (see Delete under Users).

**App.** "Delete" marks the app as deleted and moves the zips of its releases that are not deleted, and its screenshots, to the bin. The catalogue no longer lists the app, and no one can download its files. The app id stays taken. "Restore" brings them back.

Each release keeps its own `deleted_at`. An app restore brings back only the releases that were not deleted on their own. A release that someone deleted before the app was deleted stays deleted, and its zip stays in the bin.

**Release.** "Delete" marks the release and moves its zip to the bin. "Restore" on the release page moves it back. While the app is deleted, a release delete only marks the release, because the zip is already in the bin. Restoring such a release clears the mark, and the zip comes back with the app restore.

**Screenshots.** A replace or a clear of a screenshot does not use the bin and cannot be undone. Only an app delete moves screenshots to the bin.

## Categories

`/admin/categories` lists the categories an app can be in. Each has:

- A slug: the URL of the category, `/catalogue/<slug>`. It has up to 16 characters from `a-z`, `0-9` and `-`. It cannot be a page of the site, `featured`, or six letters and digits, which is the form of an app id. A change breaks the old URL.
- A name, up to 32 characters.
- An install directory, which SPUN suggests to an app in this category, with the app's title under it. It can be `/`: the suggestion is then the title at the root of the card. A sub-category can leave it empty. SPUN then uses the directory and the specificity of its parent.
- A specificity, a whole number from 0 to 65535. When an app has several categories, SPUN suggests the directory of the category with the highest specificity. On a tie, it suggests the longest directory.
- A parent, optional. It makes the category a sub-category of the parent. The parent in the catalogue also shows the apps of its sub-categories. There is one level: a sub-category cannot be a parent. The catalogue and `.spun` do not show a sub-category until it has a listed app.

A category with sub-categories cannot be deleted and cannot get a parent. Delete or move its sub-categories first.

An admin can restore a deleted category. While it is deleted, no other category can use its slug. Before you restore a sub-category, restore its parent.

## Reserved names

`/admin/reserved` lists the reserved dot command names and the reserved core names. Admins keep both lists. The site refuses a release zip with a dot command (a file at the root with a name ending `.dot`) or a core (a folder at the root with a name ending `.core`) whose name, without the extension, is reserved, in any case, unless the app has an override for that name.

- Add a name to the list of its kind. The name follows the rules of an override name, and keeps the case you type. A name that is in the list already, in any case, is refused.
- Remove a name to free it. The overrides for that name stay on their apps.
- `spun` and `spunzip` are SPUN's own dot commands. They are reserved in the code, so the page shows them without a remove button.
- A change applies to the next upload. Releases that are on the site already are not checked again; Revalidate on an app checks its releases against the lists as they are now.

## IP addresses

`/admin/addresses` has the permanent rules for IP addresses, and the addresses that a limit refused.

### Rules

A rule allows or denies one address or one network, IPv4 or IPv6, such as `203.0.113.7`, `203.0.113.0/24` or `2001:db8::/32`. The site stores each network in one form: `203.0.113.7/24` becomes `203.0.113.0/24`, and `::ffff:203.0.113.7` becomes `203.0.113.7`. A network can have one rule. When several rules have the address in their network, the most specific one wins, so a rule for one address beats a rule for its range.

- **Allow** switches off the limits for each address: `API_IP_PER_MINUTE` on the API, MCP, MCP uploads and OAuth, `NBN_MAXPERIP`, and the limit on failed logins from a Next. It also switches off the request and upload limits of every user, API key and MCP client while they work from there. Away from that address the normal limits apply to them again. The rule goes before a user's own limits, 0 included. `NBN_MAXCONNS` still applies.
- **Deny** closes every connection to SPUNServer at once, also those that are open. The CMS answers 403 to every request, pages and files included.
- A rule works in the CMS and in SPUNServer within a minute, with no restart. When they cannot read the database, the last rules stay.
- You cannot deny a network that has the address you use now, or remove a rule when another rule would then deny that address. The site refuses with `addressRule.own`.
- "Your address" is the address the CMS sees for you. If it is the address of your proxy, set `TRUSTED_PROXIES` (see [CMS.md](CMS.md)) before you add rules.

### Refused by a limit

The list has one row for each address and limit, with the first and last time and the number of refusals, newest first. A refusal takes a few seconds to show. "Limited now" marks an address that the limit refuses at this moment. The CMS cannot see the open connections of SPUNServer, so for the two connection limits the mark means a refusal in the last minute.

- **Clear** removes the row. For the API, MCP, MCP uploads and OAuth it also resets the count, so the address can try again at once. It does not reset SPUNServer: the limit on logins ends with the minute, and the connection limits end when connections close.
- **Allow** and **Deny** make a rule for that address, or change the one it has.

A row goes 7 days after its last refusal.

## Featured apps

A feature is a short article about a public app. The home page shows the live feature. The name `featured` stands for the app of the live feature, so `/catalogue/featured` and `.spun get featured` use that app.

- The article is Markdown, up to 1024 characters.
- A feature has a publish time, in the time zone of your computer, which the form names. Publishing with no time publishes at once. The database clock decides when a feature is live.
- A feature is live when it is published, not deleted, its time has passed and its app is public. When several are live, the home page shows the latest.
- Unpublish keeps the publish time, so publishing it again puts it back in its place.
- You cannot unpublish, delete or reschedule the only live feature. The site refuses with `feature.lastLive`. Publish another feature first.
- The site has no restore for a deleted feature.

## Message of the day

`/admin/motd` has the messages of the day (MOTD). The `.spun` browser shows the latest public message once on each Next. The MOTD button in the browser shows it again, and the earlier ones.

- A message has 1 to 4000 characters. Besides plain text it can use the box and block characters, and `↑ £ © Ç ü é ½ ¼ ¡ « »`. The font on the Next has no `^` and no backquote, so the site refuses them.
- The preview shows the lines as the Next does, with 56 characters to a line.
- A message gets its number when you publish it the first time. The number never changes.
- An edit of a published message does not show it again to people who have seen it. To tell everyone, publish a new message.
- A message that is not public keeps its number. The browser goes past it to the next one.

## Terms and conditions

`/admin/terms` has the versions of the terms and conditions, in Markdown up to 16000 characters.

- A version goes live at its publish time. The version that is live is the current one.
- A live version cannot be edited, unpublished or deleted. Write a new version instead.
- When a new version goes live, every user must accept it before they use the site again. The site sends a user who accepted only an older version to `/terms`. This includes admins.
- A new user accepts the live version when choosing a username.

## Client statistics

`/admin/clients` charts the information that `.spun` clients send to SPUNServer, as stored in the database. Choose the key, whether to count IP addresses or connections, and the number of days. Days are in UTC.

## Download statistics

`/admin/downloads` charts the downloads per day of every app, deleted ones too. Choose all apps or one of them, and the number of days. One app is shown by version. The chart has the most downloaded apps or versions, and the table has all of them. Days are in UTC. A publisher sees the same for their own apps at `/publish/downloads`.
