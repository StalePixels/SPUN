import { ADMIN_APPS_PAGE_SIZE } from "./appfilter";
import { IP_REFUSALS_SHOWN } from "./addresses";
import type { AdminMcpTool } from "./adminmcptext";
import { CHANGELOG_RULES, TICKET_MINUTES, UPLOAD_RETURNS, VERSION_RULES, zipRules } from "./mcptext";
import { REFUSAL_DAYS } from "./refusallog";
import { DEPENDS_SEARCH_MAX, MAX_IMAGE_PIXELS_TEXT, MAX_SCREENSHOT_TEXT, MAX_UPLOAD_TEXT, SCREENSHOT_SLOTS } from "./rules";

const text = (...parts: string[]) => parts.join("\n\n");

const DONE = "Returns {}.";
const NO_USER = "Error user.notFound: no such user.";
const NO_APP = "Error app.notFound: no such app.";
const DELETED_TOO = "It works on a deleted app too.";
const FOR_ADMINS =
  "admin.webOnly (the user is an admin: only the web pages under /admin can do this to an admin), and user.notFound";

const UPLOAD_URL = `The URL works for one upload, within ${TICKET_MINUTES} minutes. It stops working when this client is disconnected, and when its user is no longer an admin. An upload uses it up, also one that the checks then refuse: fix the cause and get a new URL. Only 413 api.bodyTooLarge and 429 api.tooManyRequests leave it working. Send no access token with the upload. Do not show the URL to anyone. The upload does not count towards any user's uploads for the hour.`;

export const ADMIN_UPLOAD_FIELDS = {
  release: {
    file: `Required. The zip, up to ${MAX_UPLOAD_TEXT}, or up to the own zip limit of the app's owner when an admin has set one.`,
  },
  screenshot: {
    file: `Required. A PNG, JPEG, GIF or WebP image of up to ${MAX_IMAGE_PIXELS_TEXT}, or a ready NXI file with a name that ends .nxi, up to ${MAX_SCREENSHOT_TEXT}.`,
  },
};

const PUBLISH_TIME_ERRORS =
  "feature.publishInvalid (publishAt is not a time in that form) and feature.publishPast (a new time is in the past)";
const TERMS_LIVE = "terms.live (the version is or was live, so it never changes: make a new version)";
const TERMS_CUT =
  "When it goes live, every user must accept it before they use SPUN again, and the API and MCP refuse them until then. This includes the admins: these tools then give api.termsNotAccepted until the admin accepts the terms at /terms.";
const MOTD_TEXT_ERRORS = "motd.length, motd.invalidCharacters (chars lists them)";
const LAST_LIVE = "feature.lastLive (the home page must have a live feature: publish another one first)";

export const ADMIN_MCP_DESCRIPTIONS: Record<AdminMcpTool, string> = {
  listUsers: text(
    "Lists every user of the site, the oldest first.",
    "No input.",
    'Returns { "users": [{ "id": "...", "username": "...", "createdAt": "2026-10-02T10:00:00.000Z", "appLimit": null, "isAdmin": false, "appCount": 3 }] }. username is null for a user who has not chosen one yet. appLimit is the user\'s own app limit, and null when the site\'s default applies. appCount does not count deleted apps.',
  ),
  getUser: text(
    "Gives one user.",
    "Input: id.",
    "Returns id, username, email, createdAt, the user's own limits (appLimit, uploadLimitMb, requestsPerMinute, uploadsPerHour: null when the site's default applies), isAdmin, disabledAt (null for an enabled user) and defaults, the site's default for each limit. An appLimit of null in defaults is no limit.",
    NO_USER,
  ),
  updateUser: text(
    "Changes the limits of one user. A limit that you leave out stays. null removes the user's own limit, so the site's default applies.",
    "Input: id, and any of appLimit, uploadLimitMb, requestsPerMinute and uploadsPerHour. It cannot make a user an admin.",
    DONE,
    "Errors: limit.notNumber, uploadLimit.range (min and max give the range) and user.notFound.",
  ),
  renameUser: text(
    "Gives a user another username. The download paths of all the user's apps change with it, and the old paths stop working at once. The old name is free for anyone to take.",
    "Input: id and username.",
    DONE,
    "Errors: username.length, username.invalidCharacters, username.taken, and user.notFound (no such user, or one who has not chosen a username yet).",
  ),
  disableUser: text(
    "Disables a user: ends their sessions, and stops their login, API keys and MCP clients. Their apps stay public. admin_enable_user undoes it. A user who is disabled already stays so.",
    "Input: id.",
    DONE,
    `Errors: ${FOR_ADMINS}.`,
  ),
  enableUser: text(
    "Lets a disabled or deleted user log in again. The apps of a deleted user stay deleted: restore each one with admin_restore_app.",
    "Input: id.",
    DONE,
    `Errors: ${FOR_ADMINS}.`,
  ),
  deleteUser: text(
    "Deletes a user: disables them, as admin_disable_user does, and deletes all their apps, as admin_delete_app does. The user's row and username stay.",
    "Nothing restores it in one step. admin_enable_user lets the user log in again, and admin_restore_app restores one app at a time.",
    "Input: id.",
    DONE,
    `Errors: ${FOR_ADMINS}.`,
  ),
  getSettings: text(
    "Gives the settings of the site.",
    "No input.",
    'Returns { "defaultAppLimit": 3 }: how many apps a user with no limit of their own can have, or null for no limit.',
  ),
  setDefaultAppLimit: text(
    "Sets how many apps a user with no limit of their own can have. It applies to all of those users at once. Apps over the limit stay.",
    "Input: limit.",
    DONE,
    "Error limit.notNumber.",
  ),
  listIpRules: text(
    "Lists the permanent rules for IP addresses, the newest first.",
    "No input.",
    'Returns { "ownAddress", "ownAction", "rules": [{ "id", "network", "action", "note", "addedBy", "createdAt" }] }. ownAddress is the address that SPUN sees for this client, or null when it is unknown, and ownAction is the rule that applies to it: allow, deny or null. The most specific rule that has an address in its network wins.',
  ),
  addIpRule: text(
    "Adds a permanent rule that allows or denies an address or a network. deny closes every connection to SPUNServer from there and makes the site answer 403 to every request. allow switches off the limits for the address and the request and upload limits of every user there, also a user's own limit of 0. A rule works within a minute. admin_remove_ip_rule removes it.",
    "Input: network, action and note.",
    DONE,
    "Errors: addressRule.invalid, addressRule.taken (the network has a rule), addressRule.noteLength, and addressRule.own (it would deny the address that this client uses now).",
  ),
  setAddressRule: text(
    "Allows or denies one address. A rule for that address alone changes to the new action and keeps its note; without one, it adds the rule. See admin_add_ip_rule for what each action does.",
    "Input: address and action.",
    DONE,
    "Errors: addressRule.invalid, and addressRule.own (it would deny the address that this client uses now).",
  ),
  removeIpRule: text(
    "Removes one rule for good. To have it again, add it again.",
    "Input: id.",
    DONE,
    "Errors: addressRule.notFound, and addressRule.own (without this rule, another one would deny the address that this client uses now).",
  ),
  listIpRefusals: text(
    `Lists the addresses that a limit refused, the last refusal first, up to ${IP_REFUSALS_SHOWN}. A row goes ${REFUSAL_DAYS} days after its last refusal.`,
    "No input.",
    'Returns { "refusals": [{ "address", "limit", "refusals", "createdAt", "lastAt", "action", "limited" }] }. limit is api, mcp, upload, oauth, login, connections or total; the last three are limits of SPUNServer. createdAt is the first refusal. action is the rule for the address, or null. limited: the limit refuses the address now; for connections and total, it did in the last minute.',
  ),
  clearIpRefusal: text(
    "Removes one row of admin_list_ip_refusals for good. For api, mcp, upload and oauth it also resets the count, so the address can try again at once. It does not reset a limit of SPUNServer.",
    "Input: address and limit.",
    DONE,
    "Errors: addressRule.invalid (not an address), and ipRefusal.notFound.",
  ),
  listApps: text(
    `Lists every user's apps by title, ${ADMIN_APPS_PAGE_SIZE} to a page.`,
    "Input: q, owner, category, visibility, status and page. All can be left out, and they work together. An app must match all of them.",
    'Returns { "filter", "page", "more", "apps": [{ "id", "title", "owner", "visibility", "deletedAt", "releaseCount", "categories" }] }. filter is what the tool used, with the category as its slug: an empty value there is no filter, so check that a name you gave is in it. more: there is another page. releaseCount counts deleted releases too.',
  ),
  getApp: text(
    "Gives one app, any user's, deleted or not.",
    "Input: id.",
    "Returns id, title, description, tags, installDir, minCore, visibility, deletedAt, ownerId, owner (the username), categories, aliases, dotOverrides and coreOverrides (the reserved names it may ship), depends (its dependencies), neededBy (the apps that list it as one), releases, newest first, and screenshots.",
    "Each release has serial, version, releaseDate, releasedAt and deletedAt. A release is out when it is not deleted and its releasedAt has come. An app is public when it is not deleted and has a release that is out. url in screenshots is a path on the SPUN site; a deleted app's screenshots are in the recycle bin.",
    NO_APP,
  ),
  updateApp: text(
    "Changes the details of any user's app. They show in the catalogue and on the Next at once. Only the fields that you send change, and the old values are lost.",
    `Input: id, and any of title, description, tags, installDir, minCore, categories and visibility. ${DELETED_TOO}`,
    DONE,
    "Errors: app.notFound, category.missing (no category in the list is left), installDir.missing, visibility.unknown, and title, description, tags, installDir and minCore codes that name what is wrong.",
  ),
  deleteApp: text(
    "Deletes any user's app. The catalogue no longer shows it, and its files cannot be downloaded: the zips of its releases and its screenshots go to the recycle bin. Apps that depend on it stay. admin_restore_app undoes it. An app that is deleted already stays so.",
    "Input: id.",
    DONE,
    NO_APP,
  ),
  restoreApp: text(
    "Restores a deleted app, with its screenshots and the releases that were not deleted on their own. If it has a release that is out, it is public again at once. An app that is not deleted stays as it is.",
    "Input: id.",
    DONE,
    NO_APP,
  ),
  moveApp: text(
    `Gives an app to another user. The release zips and screenshots move with it, so its download paths change and the old ones stop working. The new owner's app limit does not apply. To undo it, move the app back. ${DELETED_TOO}`,
    "Input: id, the app id, and userId, the new owner.",
    DONE,
    "Errors: app.notFound, and user.notFound (no such user, or one with no username).",
  ),
  revalidateApp: text(
    "Runs the checks of an app edit and of a release upload again, on the app and on the stored zip of each release that is not deleted. It changes nothing.",
    "Input: id.",
    'Returns { "app": null, "releases": [{ "serial", "version", "error" }] }. app and each error are null when the checks pass, or the problem.',
    "Error app.notFound: no such app, or it is deleted.",
  ),
  addAlias: text(
    `Gives an app an alias, a short name that works like its id. The alias spun names the app that the home page offers as the SPUN client. ${DELETED_TOO}`,
    "Input: id and alias.",
    DONE,
    "Errors: alias.length, alias.invalidCharacters, alias.reserved, alias.isAppId, alias.taken and app.notFound.",
  ),
  moveAlias: text(
    "Moves an alias from one app to another. People who use the alias get the other app at once. To undo it, move it back.",
    "Input: id, the app that has the alias, alias, and target.",
    DONE,
    "Errors: alias.notFound (the app does not have this alias), and app.notFound.",
  ),
  removeAlias: text(
    "Removes an alias from an app for good. The name stops working at once and is free for any app. To have it again, add it again.",
    "Input: id and alias.",
    DONE,
    "Errors: alias.notFound and app.notFound.",
  ),
  addOverride: text(
    "Lets one app ship a dot command or a core with a reserved name. It applies to the app's next upload. It has no effect while the name is not reserved.",
    "Input: id, kind and name. The name is stored in small letters.",
    DONE,
    "Errors: app.notFound, dotOverride.taken or coreOverride.taken, and dotName or coreName codes: missing, length, invalidCharacters and nameEnd.",
  ),
  removeOverride: text(
    "Takes an override away from an app, so its next upload with that reserved name is refused. Releases that are on the site stay. To have it again, add it again.",
    "Input: id, kind and name.",
    DONE,
    "Errors: app.notFound, and dotOverride.notFound or coreOverride.notFound.",
  ),
  searchDepends: text(
    `Searches the public apps for dependencies of an app, as if the app's owner searched: the owner's secret apps are found by text too, and another user's secret app only by its exact id or alias. Up to ${DEPENDS_SEARCH_MAX} apps, by title. For apps with no release that is out, use admin_list_apps with the owner.`,
    "Input: id, the app that needs them, and q, the search text.",
    'Returns { "apps": [{ "id", "title", "username", "deleted" }] }.',
    NO_APP,
  ),
  setDepends: text(
    "Sets the dependencies of any user's app: the apps that SPUN on the Next installs or updates first. The list replaces the one the app has. It reaches the Next only with the app's next release, because each release keeps the list it was made with.",
    `Input: id and depends. ${DELETED_TOO}`,
    DONE,
    "Errors: depends.unknown (names lists the ids that are not apps, or are deleted), depends.self, depends.tooMany and app.notFound.",
  ),
  getRelease: text(
    "Gives one release of any user's app, deleted or not.",
    "Input: id, the app id, and serial.",
    "Returns appTitle, serial, version, releaseDate, releasedAt, changelog, deletedAt, path (the zip's path on SPUNServer while it is not deleted) and depends (the dependencies it was made with).",
    "Errors: app.notFound and release.notFound.",
  ),
  updateRelease: text(
    "Changes the version, release date or changelog of a release, also of one that is out. Only the fields that you send change, and the old values are lost.",
    "A date in the future takes a release that is out away until then. An empty releaseDate puts the release out now, and so does a date in the past. SPUN offers the highest serial that is out. This tool does not check the order of the dates, which set_release_date does for publishers.",
    "Input: id, the app id, serial, and any of version, releaseDate and changelog.",
    VERSION_RULES,
    CHANGELOG_RULES,
    DONE,
    "Errors: version.length, version.invalidCharacters, version.taken, releaseDate.invalid, changelog.length, changelog.invalidCharacters, app.notFound and release.notFound.",
  ),
  deleteRelease: text(
    "Deletes one release. Its zip goes to the recycle bin and cannot be downloaded. When no release is left that is out, the app is no longer public. admin_restore_release undoes it. A release that is deleted already stays so.",
    "Input: id, the app id, and serial.",
    DONE,
    "Errors: app.notFound and release.notFound.",
  ),
  restoreRelease: text(
    "Restores a deleted release and its zip. If its date has come, it is out again at once. While the app is deleted, the zip comes back only with admin_restore_app. A release that is not deleted stays as it is.",
    "Input: id, the app id, and serial.",
    DONE,
    "Errors: app.notFound and release.notFound.",
  ),
  uploadRelease: text(
    "Gives a one-time URL to upload a zip as a new release of any user's app. The upload publishes the release: it is out at once, or at its releaseDate when that is in the future. admin_delete_release takes it back, but its version is never free again.",
    UPLOAD_URL,
    "Input: id, the app id, version, releaseDate and changelog.",
    UPLOAD_RETURNS("release"),
    VERSION_RULES,
    CHANGELOG_RULES,
    ...zipRules("the own zip limit of the app's owner when an admin has set one"),
    'The URL answers 201 and { "serial", "dotMoves", "coreMoves" }: the new serial, the dot commands that SPUN on the Next moves to C:/dot/, and the core folders that it installs to /machines/. Tell the admin about each. An error is a status from 400 up and { "error": { "code" } }: a file code above, file.missing, file.notZip, version.taken, release.waiting (a release with a later date waits, names gives its version), app.releasesFull, app.notFound, api.termsNotAccepted or upload.badTicket (404: the URL is unknown, used or expired, or may no longer be used).',
    "Errors of this tool: app.notFound (no such app, or it is deleted), version.length, version.invalidCharacters, releaseDate.invalid, changelog.length and changelog.invalidCharacters.",
  ),
  uploadScreenshot: text(
    `Gives a one-time URL to upload a screenshot into one slot of any user's app. The upload shows on the site at once and replaces the screenshot in the slot, which is then lost: there is no restore. Slots are 1 to ${SCREENSHOT_SLOTS}; slot 1 is the main screenshot.`,
    UPLOAD_URL,
    "Input: id, the app id, and slot.",
    UPLOAD_RETURNS("screenshot"),
    'The URL answers 200 and { "slot", "width" }. SPUN converts an image to 256x192 or 320x256. An error is a status from 400 up and { "error": { "code" } }: screenshot.missing, screenshot.tooLarge, screenshot.notImage, screenshot.tooManyPixels, screenshot.badNxi, app.notFound, api.termsNotAccepted or upload.badTicket (404: the URL is unknown, used or expired, or may no longer be used).',
    `Errors of this tool: app.notFound (no such app, or it is deleted), and screenshot.notFound for a slot outside 1 to ${SCREENSHOT_SLOTS}.`,
  ),
  deleteScreenshot: text(
    "Clears one screenshot slot of any user's app and deletes its files for good. There is no restore.",
    "Input: id, the app id, and slot.",
    DONE,
    "Errors: app.notFound (no such app, or it is deleted), and screenshot.notFound (the slot is empty or does not exist).",
  ),
  listCategories: text(
    "Lists every category, deleted ones too. Each top-level category is followed by its sub-categories.",
    "No input.",
    'Returns { "categories": [{ "id", "parent", "slug", "name", "installDir", "specificity", "deletedAt" }] }. parent is null for a top-level category. An empty installDir in a sub-category means that it uses its parent\'s directory and specificity.',
  ),
  addCategory: text(
    "Adds a category. Publishers can choose it at once.",
    "Input: slug, name, parent, installDir and specificity. parent left out is a top-level category, which needs an installDir. specificity left out is 0.",
    'Returns { "id": 12 }.',
    "Errors: category.taken (a category has the slug, maybe a deleted one), category.reserved, category.appIdForm, category.length, category.invalidCharacters, category.specificity, category.parent (the parent is not a top-level category that is live) and the installDir codes.",
  ),
  updateCategory: text(
    "Changes a category. Only the fields that you send change. A new slug breaks the old URL of the category at once.",
    "Input: id, and any of slug, name, parent, installDir and specificity. parent null makes it a top-level category, which needs an installDir.",
    DONE,
    "Errors: as for admin_add_category, category.hasSubcategories (a category with sub-categories cannot get a parent) and category.notFound.",
  ),
  deleteCategory: text(
    "Deletes a category. The catalogue no longer shows it, and apps are no longer in it. The apps stay, also those in no other category. admin_restore_category undoes it, with its apps. A category that is deleted already stays so.",
    "Input: id.",
    DONE,
    "Errors: category.notFound, and category.hasSubcategories (delete or move its sub-categories first).",
  ),
  restoreCategory: text(
    "Restores a deleted category, with the apps it had. A category that is not deleted stays as it is.",
    "Input: id.",
    DONE,
    "Errors: category.notFound, and category.parent (its parent is deleted or is a sub-category: restore the parent, or set another one with admin_update_category, first).",
  ),
  listReservedNames: text(
    "Lists the names of dot commands and cores that no release may ship, unless its app has an override.",
    "No input.",
    'Returns { "builtIn": { "dot", "core" }, "names": { "dot", "core" } }. The names in builtIn are SPUN\'s own and cannot be removed.',
  ),
  addReservedName: text(
    "Reserves the name of a dot command or a core. It applies to the next upload: releases that are on the site stay.",
    "Input: kind and name. The name keeps the case that you give it.",
    DONE,
    "Errors: reservedName.taken, and dotName or coreName codes: missing, length, invalidCharacters and nameEnd.",
  ),
  removeReservedName: text(
    "Takes a name off the reserved list, so any publisher can ship it from the next upload on. The overrides of apps for that name stay. To reserve it again, add it again.",
    "Input: kind and name.",
    DONE,
    "Error reservedName.notFound: the list does not have the name, or it is one of SPUN's own.",
  ),
  listFeatures: text(
    "Lists the featured articles that are not deleted: drafts and published ones. The home page shows one.",
    "No input.",
    'Returns { "liveId", "features": [{ "id", "appId", "title", "published", "publishAt", "appPublic" }] }. title is the app\'s. liveId is the feature on the home page, or null. A feature is live when it is published, its publishAt has come and its app is public; of those, the home page shows the one with the latest publishAt. admin_get_feature gives an article.',
  ),
  getFeature: text(
    "Gives one featured article.",
    "Input: id.",
    "Returns id, appId, title (the app's), article (Markdown), articleHtml, published, publishAt and appPublic.",
    "Error feature.notFound: no such feature, or it is deleted.",
  ),
  searchFeatureApps: text(
    "Searches every user's apps that are not deleted by title, description and tags, to choose one to feature.",
    "Input: q, the search text. Empty, nothing is found.",
    'Returns { "apps": [{ "id", "title", "owner", "appPublic" }] }. A feature of an app that is not public does not show.',
  ),
  getLastArticle: text(
    "Gives the article that was last saved for an app, also from a deleted feature, as a start for a new one.",
    "Input: id, the app id.",
    "Returns id, title, appPublic and article, which is null when the app never had one.",
    "Error app.notFound: no such app, or it is deleted.",
  ),
  createFeature: text(
    "Makes a draft of a featured article about an app. Nothing goes live: publish it with admin_publish_feature.",
    "Input: appId, article and publishAt.",
    'Returns { "id": 12 }.',
    `Errors: app.notFound (no such app, or it is deleted), feature.articleLength, ${PUBLISH_TIME_ERRORS}.`,
  ),
  updateFeature: text(
    "Changes a featured article or its time. Only the fields that you send change, and the old text is lost. A draft stays a draft. A published one stays published: a change to a live article shows on the home page at once.",
    "Input: id, and any of article and publishAt.",
    DONE,
    `Errors: feature.notFound, feature.articleLength, ${PUBLISH_TIME_ERRORS}, and ${LAST_LIVE} when a time in the future would take the only live feature away.`,
  ),
  publishFeature: text(
    "Publishes a featured article. With a time in the future it goes live at that time. Otherwise it goes live now, and the home page, /catalogue/featured and .spun get featured change to its app, unless a live feature has a later time. admin_unpublish_feature undoes it.",
    "Input: id and publishAt. A feature that was unpublished goes back to its old place in time when publishAt is left out.",
    DONE,
    `Errors: feature.notFound, ${PUBLISH_TIME_ERRORS}, and ${LAST_LIVE}.`,
  ),
  unpublishFeature: text(
    "Takes a featured article off the home page, or out of the schedule. It keeps its text and its time. admin_publish_feature publishes it again.",
    "Input: id.",
    DONE,
    `Errors: feature.notFound, and ${LAST_LIVE}.`,
  ),
  deleteFeature: text(
    "Deletes a featured article. There is no restore, but admin_get_last_article still gives the text while it is the last one saved for its app.",
    "Input: id.",
    DONE,
    `Errors: feature.notFound, and ${LAST_LIVE}.`,
  ),
  listTerms: text(
    "Lists the versions of the terms and conditions that are not deleted.",
    "No input.",
    'Returns { "currentId", "terms": [{ "id", "state", "published", "publishAt" }] }. state is draft, scheduled, current or past. currentId is the version that users must accept, or null. admin_get_terms gives a text.',
  ),
  getTerms: text(
    "Gives one version of the terms and conditions.",
    "Input: id.",
    "Returns id, text (Markdown), textHtml, published and publishAt.",
    "Error terms.notFound: no such version, or it is deleted.",
  ),
  createTerms: text(
    "Makes a draft of a new version of the terms and conditions. Nothing goes live: publish it with admin_publish_terms.",
    "Input: text and publishAt.",
    'Returns { "id": 12 }.',
    `Errors: terms.textLength, ${PUBLISH_TIME_ERRORS}.`,
  ),
  updateTerms: text(
    "Changes a version that is not live yet. Only the fields that you send change, and the old text is lost. A draft stays a draft. A scheduled one stays scheduled, and an empty publishAt puts it live now.",
    TERMS_CUT,
    "Input: id, and any of text and publishAt.",
    DONE,
    `Errors: terms.notFound, ${TERMS_LIVE}, terms.textLength, ${PUBLISH_TIME_ERRORS}.`,
  ),
  publishTerms: text(
    "Publishes a version of the terms and conditions. With a time in the future it goes live at that time, and until then admin_unpublish_terms undoes it. Otherwise it goes live now, and that cannot be undone: a live version cannot be changed, unpublished or deleted.",
    TERMS_CUT,
    "Input: id and publishAt.",
    DONE,
    `Errors: terms.notFound, ${TERMS_LIVE}, ${PUBLISH_TIME_ERRORS}.`,
  ),
  unpublishTerms: text(
    "Makes a scheduled version a draft again. It keeps its text and its time.",
    "Input: id.",
    DONE,
    `Errors: terms.notFound and ${TERMS_LIVE}.`,
  ),
  deleteTerms: text(
    "Deletes a version that is not live yet. There is no restore.",
    "Input: id.",
    DONE,
    `Errors: terms.notFound and ${TERMS_LIVE}.`,
  ),
  listMotds: text(
    "Lists the messages of the day of .spun: the drafts, then the others, newest first.",
    "No input.",
    'Returns { "motds": [{ "id", "serial", "state", "published", "publishedAt" }] }. state is draft, public or notPublic. serial is the message\'s number, which it gets when it is published the first time and keeps; null for a draft. admin_get_motd gives a text.',
  ),
  getMotd: text(
    "Gives one message of the day.",
    "Input: id.",
    "Returns id, serial, text, published and publishedAt (the first publish).",
    "Error motd.notFound.",
  ),
  createMotd: text(
    "Makes a draft of a message of the day. Nobody sees it before admin_publish_motd. A message cannot be deleted.",
    "Input: text.",
    'Returns { "id": 12 }.',
    `Errors: ${MOTD_TEXT_ERRORS}.`,
  ),
  updateMotd: text(
    "Replaces the text of a message of the day; the old text is lost. A public message stays public and changes at once, but .spun does not show it again to people who have seen it: publish a new message for that.",
    "Input: id and text.",
    DONE,
    `Errors: motd.notFound, ${MOTD_TEXT_ERRORS}.`,
  ),
  publishMotd: text(
    "Publishes a message of the day, now. Every Next shows the latest public message once, when the .spun browser starts. admin_unpublish_motd takes it away, but not from people who have seen it. A message that was public before keeps its number, so it does not become the latest.",
    "Input: id.",
    DONE,
    "Error motd.notFound.",
  ),
  unpublishMotd: text(
    "Takes a message of the day away from the public. It keeps its text and number, and .spun goes past it to the next one. admin_publish_motd publishes it again.",
    "Input: id.",
    DONE,
    "Error motd.notFound.",
  ),
  getClientStats: text(
    "Gives what .spun clients told SPUNServer about themselves, counted for each day.",
    "Input: key, measure and range. All can be left out.",
    'Returns { "keys", "key", "measure", "range", "days", "values": [{ "value", "total", "counts" }] }, the largest total first. keys are the keys that clients have sent, and key is the one used, or null when there is none. days lists each day (YYYY-MM-DD, UTC), oldest first, and counts has the number for each of them, in the same order. total is the sum of counts, so an address that comes on two days counts twice.',
  ),
  getDownloads: text(
    "Gives the downloads per day of every user's apps, deleted ones too: by app, or for one app by version.",
    "Input: app and range. Both can be left out.",
    'Returns { "range", "days", "apps": [{ "id", "title", "total", "counts" }] }, or, with app, { "range", "days", "app", "versions": [{ "version", "total", "counts" }] }, most downloads first. days lists each day (YYYY-MM-DD, UTC), oldest first, and counts has the downloads on each of them, in the same order. title has the owner\'s username after it.',
    "Error app.notFound: no such app, or it never had a download.",
  ),
};
