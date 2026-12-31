# Using SPUN on the Next

SPUN is a package manager for the ZX Spectrum Next. It finds apps in the SPUN catalogue, installs them, and updates the apps it installed. The program on the Next is the dot command `.spun`.

## Install SPUN

There are two ways. Both start on the front page of the SPUN site.

**With `.nbnget`.** If your Next already has `.nbnget`, run the command the front page shows:

```
.nbnget /dot/spun : ../spun get spun
```

It downloads `.spun` into the current directory, then runs it to install SPUN.

**With the zip.** Use "Download the SPUN zip" on the front page, and unpack the zip on the SD card of your Next. Then run `spun.bas`. The menu runs `spun.dot` to install SPUN, which puts `.spun` in `C:/dot/`, so it runs from any directory.

The browser needs core 3.02.00 or later.

## What is in the SPUN zip

- `spun.dot`: the dot command.
- `spun.bas`: the SPUN menu. Its source is `src/client/zip/spun.txt`.
- `spun.gde`: the guide. Open it from the menu, or with `.guide spun.gde`.
- `README.txt`: a short note, with the credit for the DEFLATE code.

The menu offers: browse the catalogue, update installed apps, install an app by its id or alias, and read the guide.

## The `.spun` command

The commands and options are in `src/client/dot/help.txt`, which `.spun` shows when you run it with a wrong option. The guide, `src/client/zip/spun.gde`, explains each one.

In short: `.spun find TEXT`, `.spun info APPID`, `.spun get APPID` and `.spun update`. With no command, `.spun` opens the SPUN browser. `APPID` can also be an alias. `get featured` installs the app that the site currently features.

## The browser

Run `.spun` with no command, or choose "Browse the catalogue" in the menu.

- **The list.** It shows the apps in the catalogue with their id, title, publisher, version and release date. A checkmark in the Inst column marks each installed app. Move with the cursor keys and open an app with ENTER or a click. The buttons are Prev, Next, Search, Category, Help and Quit. A button that does nothing on the current screen is grey, and its key and click do nothing. The title bar has Log In, or shows "Logged In". See "My Apps" below. Help shows the same text as `help.txt`.
- **Search.** Search (key S) opens a box at the bottom of the screen. ENTER searches; EDIT or BREAK closes the box. Once the mouse has moved, a click closes the box and acts on what you clicked.
- **Category.** Category (key C) shows the categories in place of the list. Choose one with the cursor keys and ENTER, or a click. "All" removes the filter. Back (key B), EDIT or BREAK returns to the list unchanged. With a category chosen, the list and a search show only the apps in it, and the status line names it.
- **MOTD.** When SPUN has a new message of the day, the browser shows it at the start, once on each Next. MOTD on the title bar (key M) opens the latest message at any time. Scroll with the cursor keys. Prev (P) and Next (N) show the other messages. Close (C), EDIT or BREAK closes it.
- **The pointer.** The mouse pointer hides when you press a key, and comes back when the mouse moves.
- **The app screen.** It shows the details of the app, its releases, and its screenshots (keys 1 to 5 show one in full). ENTER or a click on a release shows its changelog. The buttons are Back, Changelog, Install, Quit, Advanced and Queue.
- **Install.** Install asks where to put the app, as described below, and then installs it. During the download and unzip, the browser hides the buttons and the status line shows the app's title and the progress. If a file in the app already exists, SPUN asks whether to overwrite it once, overwrite all, or cancel.
- **Updates.** When the browser starts and installed apps have a newer release, it offers to update them or ignore them.
- **Queue.** Queue (key U) on an app's screen puts the app in the install queue. The button is then Unqueue, with the same key, and takes it out. Queue on the list shows the queue: Install installs the apps one after the other, with the same questions as a single install. Auto (key A) installs them with no questions: a new app goes to its suggested directory, an installed app is updated where it is, or skipped when it is up to date, and files that exist are overwritten. It asks only for the directory of a new app that suggests none. Clear empties the queue. Cancel in the question of an app takes that app out of the queue. BREAK stops the installs, and the apps that are not installed stay in the queue; during an install, hold it until the page says "Stopping after this app", and SPUN then finishes that app. The queue holds 20 apps. Quit warns when apps are still waiting.
- **Advanced.** Cache (key A) deletes the cached screenshots of the app. Stop (key S), for an installed app, stops its updates. See "My Apps" below.

## My Apps

My Apps is the list of apps in your SPUN account. SPUN logs in to your account when your Next has the key file `C:/sys/nbnid.key`. Log In in the browser makes that file, and so does the dot command `.nbnid`. The browser, `.spun update` and `.spun get` log in. With no key file, SPUN works without an account.

- **Logging in.** Log In (key L) is at the right-hand end of the browser's title bar, and works on the list. Your Next makes a key, which takes about half a minute, then shows a QR code. Scan it with your phone, or type the address under it, and approve the Next when both show the same check code. BREAK cancels. The browser then logs in, offers updates and saved apps as it does when it starts, and the title bar shows "Logged In". If the pairing fails, the list shows why, and a key file that was there stays as it was.
- **Installing adds.** When you install an app, SPUN adds it to My Apps. Its dependencies are not added.
- **Apps you already have.** When the browser or `.spun update` starts, SPUN adds the installed apps to My Apps. It does not add `.spun` itself, a dependency of another installed app, or an app you removed.
- **Apps you do not have.** When apps in My Apps are not installed on this Next, the browser and `.spun update` ask "Install saved apps from server?", after the updates.
  - Yes asks where to install each app, with the same questions as a single install.
  - No installs none of them. SPUN asks again next time.
  - Auto installs all of them and asks nothing. Each app goes to the directory its publisher suggested, and SPUN overwrites files that are already there. When apps have no suggested directory, SPUN asks for one. When apps cannot be installed, SPUN shows why and goes on with the others.
  - BREAK stops the installs. During an install, hold it until SPUN says "Stopping after this app". SPUN then finishes that app. The apps that are left are offered again next time.
- **Stopping updates.** Stop, in Advanced on the app screen, or "Remove from My Apps" on the web site, takes the app out of My Apps. SPUN then deletes its line from the catalogue file. After a removal on the web site, this happens the next time you start the browser or `.spun update`. The files of the app stay, and SPUN no longer updates it.
- **Stopping without an account.** With no key file, Stop only deletes the line. With a key file, SPUN must be logged in: Stop tries to log in again, and shows why when it cannot.
- **Undoing that.** Install the app again on the Next. If you save it again on the web site, it is one of the saved apps that SPUN asks to install.

If you see "Session expired - please run .nbnid pair to log in again", your account no longer accepts the key. `.nbnid pair` makes a new one, and so does Log In. SPUN still installs and updates apps without it.

## The screenshot cache

SPUN keeps each screenshot it downloads in `C:/tmp/spun/<appid>/`, and shows it from the card the next time. It downloads a screenshot again when the publisher changes it, or when you delete its file from the cache.

## Where apps install

The first time you install an app, SPUN offers the install directory that the publisher suggested, on drive `C:`. You can accept it, or choose another directory in the NextZXOS file browser. SPUN does not install to a +3DOS drive, such as the RAM disk or a mounted `.P3D` or `.DSK` image: these have no directories. This also applies to an update of an app that is on such a drive.

SPUN remembers the directory. An update goes to the same place. If the installed release is the latest, SPUN asks before it installs the same release again. If the installed release is newer than the latest on the server, SPUN does not install.

If the app has dot commands, SPUN moves them to `C:/dot/` after the install.

If the app has cores, SPUN installs each one to `/machines/` on the drive the app installs to.

## Dependencies

An app can depend on other apps. Before SPUN installs or updates an app, it installs each dependency that is not installed, and updates each one that has a newer release. The dependencies of a dependency go in first. SPUN asks no question for a dependency: an installed one stays where it is, and a new one goes to the directory that its publisher suggested. A new dependency with no suggested directory goes to the directory of the app that lists it.

An answer to "Overwrite" holds for the rest of the install. All overwrites every file of the app and its dependencies without asking again, and in an update it holds for every app of the update. Cancel stops the app and all its dependencies, and in an update it stops the whole update. What was installed before the Cancel stays installed.

When a dependency is no longer on SPUN, SPUN warns, installs the rest, and tells the server which one it was.

## Core versions

An app can need a minimum version of the Next's core. SPUN does not install any apps that depend on a newer core than the Next has, directly or through a dependency. The message names the app and the core it needs, for example `Dependency core01 needs core 3.03.03`. The check comes before any question, so a refusal changes nothing on the card. Updates skip these apps and show the message.

## The catalogue file

SPUN keeps the list of what it installed in the text file `C:/sys/spun.cat`. Each line has the app id, the serial of the installed release in four hex digits, the version, and the install directory, separated by spaces:

```
abc123 0003 1.2 C:/apps/myapp
```

SPUN ignores empty lines and lines that start with `#` or `;`. If a line is bad, `.spun` stops and names the line number before it changes anything. If you delete a line, SPUN no longer updates that app. The files of the app stay.

## The web site

The catalogue is also on the web site, at `/catalogue`. You can read it without an account.

- Search with the search box, and filter by category. A category also shows the apps in its sub-categories. The links to its sub-categories show when you open it. The eye beside a sub-category hides its apps from the list and the search, and brings them back.
- To search for tags, put a `#` before each one. `#2 #rts` finds the apps that have both, in any order. You can add other words: `tank #rts`. A tag also finds longer tags that start with it, so `#2` finds `#2-player`. The app's page shows its tags, and each one is a link to a search for it.
- The app id, for `.spun get`, is on each app in the list and on the app's page.
- Open an app to see its details, and to download the latest release as a zip.
- Every page also exists as Markdown: add `.md` to the address.
- With an account you have My Apps, the apps SPUN keeps up to date when you log in from your Next. "Save to My Apps" is on each app and in the catalogue list, and changes to "Remove from My Apps" when the app is saved. Your list is on the "My Apps" tab of your account page, `/me/apps`, newest first.
- SPUN remembers the apps you removed, and does not add them from your Next again. To undo a removal, save the app again.
