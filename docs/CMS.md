# Running the CMS and SPUNServer

This page is for the person who hosts SPUN. It covers the two servers, the database, the storage directory, mail to the admin, and what to back up.

## What runs

`docker/compose.yml` runs one Compose project, `spun`, with four services:

- `cms`: the web site and the API (Next.js, source in `src/web`). Publishers upload releases here and admins manage the site here.
- `spun-server`: SPUNServer (source in `src/server`). The `.spun` dot command on a Next connects to it. It uses the NBN protocol of NBNtools, on port 48128. The `.spun` client has this port compiled in, so change it with `SPUN_PORT` only if you also build a client for it. Its log is JSON lines from pino; to read it as text, pipe it through `npx pino-pretty`, for example `docker compose logs spun-server | npx pino-pretty`.
- `mariadb`: the database.
- `redis`: the claim set of each user, request counters and the nonces of signed API requests.

The CMS writes the storage directory. SPUNServer reads only `STORAGE_DIR/public`, mounted read-only, and reads the database. SPUNServer writes the download counts (`apps.downloads` and `download_days`), what clients send with `LOG` (`client_log`), the apps that users save and remove from their Next (`saved_apps`), and the addresses that its limits refuse (`ip_refusals`).

Users log in through an NBN:ID server (an OIDC server). The CMS has no passwords of its own.

## Settings files

These files list every setting, with a comment on each:

- `docker/.env.example`: host paths, database name and passwords, ports. Copy it to `docker/.env`.
- `src/web/.env.example`: the CMS settings. Copy it to `docker/cms.env`, without the keys that `docker/.env.example` says `compose.yml` sets itself.
- `src/server/.env.example`: connection limits and the NBN:ID login of SPUNServer. A `docker/server.env` is optional.

None of these files is committed. Treat `AUTH_SECRET`, `API_KEY_SECRET`, `AUTH_NBN_SECRET`, `NBNID_CLIENT_SECRET` and the database passwords as secrets.

`API_KEY_SECRET` signs every API key. If you change it, every existing API key stops working.

## Set up

1. Clone the repository with its submodule: `git clone --recurse-submodules`. The SPUNServer image compiles the NBN engine from `src/vendor/NBNtools`.
2. Make the host directories named in `docker/.env`. Make `STORAGE_DIR_HOST/public` first and give it to user id 1000. If it does not exist, Docker makes it as root and the CMS cannot write to it. Use local disks for the MariaDB and Redis directories, not NFS.
3. Register the CMS as a client on your NBN:ID server and put the issuer, client id and secret in `cms.env`.
4. Set `AUTH_URL` to the address people use for the CMS, for example `https://spun.example.com`. Login works only on that host name.
5. Start: `docker compose up --build -d` in `docker/`.
6. Put a reverse proxy with TLS in front of the CMS. The CMS listens on `127.0.0.1:48180` by default. Do not publish it on a public address. SPUNServer is published on its port directly.

   The CMS limits the rate of API, MCP and OAuth requests for each client address. To find that address, it reads `X-Forwarded-For` from right to left, skips each address in a trusted network, and takes the first address that is left. By default the trusted networks are the private and local ranges: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `127.0.0.0/8`, `::1/128`, `fc00::/7` and `fe80::/10`. If a proxy reaches the CMS from a public address, set `TRUSTED_PROXIES` in `cms.env` to your list of networks. It replaces the default list. When every address is trusted, the CMS uses the last one.

### Login from the Next

A Next that is paired with `.nbnid` can log in to SPUNServer. SPUNServer asks your NBN:ID server which account the Next belongs to. The NBN:ID server must run the `nbnid` extension. Put these in `docker/server.env`:

- `NBNID_URL`: the address of the check, for example `https://id.example.com/token/nbnid`.
- `NBNID_CLIENT_ID` and `NBNID_CLIENT_SECRET`: the client id and secret of the CMS, as `AUTH_NBN_ID` and `AUTH_NBN_SECRET` in `cms.env`. The Next signs the client id, so the `.spun` build must have the same one. The CMS and SPUNServer must use the same NBN:ID server, because SPUNServer finds the user by the account id that the CMS stored at login.

Without all three settings nobody can log in from a Next, and everything else works.

NBN:ID accepts a Next only from the address that it was paired from. SPUNServer sends the address of the connection, so SPUNServer must see the real address of each Next. Behind a TCP proxy, or with Docker Desktop, every Next has the address of the proxy or gateway, and NBN:ID refuses the login.

SPUNServer waits 5 seconds for NBN:ID. It limits failed logins from each address, and does not write signatures or secrets to its log.

### The database

MariaDB makes the empty database and its account on the first start. It does not make the tables. The tables are defined in `src/web/src/db/schema.ts`, and the repository has no migrations. To make them, run `drizzle-kit push` in `src/web` with `DATABASE_URL` set to your database. The test setup, `src/web/e2e/reset.mts`, makes its tables the same way.

The CMS needs some rows to exist before it is useful:

- At least one live version of the terms and conditions, and at least one category, which an admin can add in `/admin` once logged in.
- A row in `settings` with the slug `default_app_limit`. The Settings page changes this row but does not create it. Without it, users have no app limit.

### Screenshot CRCs

Each row in `screenshots` has the CRC32 of the screenshot's thumbnail file (`thumb_crc`) and of its NXI file (`nxi_crc`). SPUNServer sends them to `.spun`, which uses them to keep the pictures it downloads in a cache on the SD card. The CMS sets both values when it writes a screenshot. The value 0 means "not known": SPUNServer does not send it, and `.spun` does not cache that file.

### The first admin

The first user who logs in becomes the admin. Log in once yourself before you announce the site. Every user after that is a normal user. An admin can make other users admins in `/admin/users`; see [ADMIN.md](ADMIN.md).

## Building `.spun` for your own server

`.spun` has its server and port compiled in. To use it with your server, build it with a name of its own. In `src/client/dot`, write the settings in `.env.<name>`, then run `make NAME=<name> zip`. The comment at the top of `src/client/dot/Makefile` lists the settings.

The zip is `BUILD-<name>/<name>-<version>.zip`. On the Next, the dot command is `.<name>`, and the title bar, help, menu and guide show your name. It keeps its own catalogue and screenshot cache, so it does not touch an installed `.spun`.

For the build to update itself, publish the zip as an app on your CMS. Then, in `/admin`, give the app an alias that is the same as `UPDATE_ID` (by default, the build name).

`THEME_COLOUR` in `docker/.env` sets the colour of the web site. Use the same byte as in the client's `.env.<name>`. The CMS reads it when the image builds, so run `docker compose up --build -d` after a change.

## Storage layout

`STORAGE_DIR` has three directories.

- `public`: what SPUNServer serves. Release zips are at `public/<username>/<appid>-<serial as 4 hex>.zip` and screenshots at `public/<username>/nxi/<appid>/<slot>`, with thumbnails in `public/<username>/thumb/<appid>/<slot>`. These are public download paths that `.spun` uses, so do not change the layout.
- `bin`: the recycle bin, below.
- `assets`: web assets, such as the PNG copies of screenshots. SPUNServer does not mount it.

Do not put symbolic links in `STORAGE_DIR/public`. SPUNServer checks that a requested path is inside its directory in `isInsideRoot` (`src/vendor/NBNtools/server/src/lib/Server.ts`). That check uses `path.resolve`, not `realpath`, so a link inside the directory can point to a place outside it.

## The recycle bin

The CMS never removes a release zip. A delete moves the file from `public` to `bin`, so an admin can see and undo every delete in `/admin`.

Names in the bin are flat:

- A release zip is `<appid>-<serial as 4 hex>.zip`.
- A screenshot is three files: `<appid>-nxi-<slot>`, `<appid>-png-<slot>` and `<appid>-thumb-<slot>`.

These names have no user name, so they are unique only because app ids are never reused. SPUNServer does not mount the bin, so a deleted file cannot be downloaded.

A screenshot replace or clear does not use the bin. The CMS overwrites or removes the old files. Only the delete of a whole app moves its screenshots to the bin.

The CMS has no setting or page to empty the bin. Files leave it only when an admin restores them.

## Downloads

Only SPUNServer counts downloads. It adds one to `apps.downloads` when a Next confirms that a transfer finished, and one to the row in `download_days` for that app, release and UTC day. `download_days` has no address, connection or user. A download from the web site is not counted, on purpose.

## Screenshot conversion

The CMS uses `sharp` to convert screenshots. It must work on both arm64 and amd64, inside Docker and outside it. The CMS image is built on Alpine (musl), and `src/web/pnpm-lock.yaml` lists the prebuilt `sharp` packages for the glibc and musl builds of both architectures. After a change to `sharp` or to the base image, upload a PNG screenshot on each architecture you run.

## Mail to the admin

The CMS can send one plain-text mail to an admin address for each event you choose. A mail names the app, its publisher and the user who acted, with links. A screenshot mail has the image attached.

The CMS sends mail only when `SMTP_HOST` and `ADMIN_NOTIFY_EMAIL` are set, and then only for the events in `NOTIFY_EVENTS`. `src/web/.env.example` lists the event names, and `NOTIFY_EVENTS` in `src/web/src/lib/notices.ts` is the same list. The CMS ignores a name it does not know, and writes that name to its log at each event.

The CMS sends mail after the response, so a mail server that is slow or down never blocks a user. The CMS writes a failed mail to its log and does not try again.

## Backups

Back up these together:

- The MariaDB data, or a dump of the database. Users, apps, releases, aliases, terms and download counts are only here.
- All of `STORAGE_DIR`: `public`, `bin` and `assets`. The zips in `public` and `bin` exist nowhere else.
- `docker/.env`, `docker/cms.env` and `docker/server.env`. Without `API_KEY_SECRET`, publishers must make new API keys.

Take the database and `STORAGE_DIR` at about the same time.

Redis keeps the claim set stored at each login, request counters and the nonces of recent API requests. The CMS replaces a user's claims at each login.
