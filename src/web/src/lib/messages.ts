import type { CoreMove } from "./cores";
import type { DotMove } from "./dotcommands";
import type { Problem } from "./problems";
import {
  INSTALL_DIR_BANNED,
  MAX_IMAGE_PIXELS_TEXT,
  MAX_SCREENSHOT_TEXT,
  MAX_UNPACKED_TEXT,
  MAX_UPLOAD_BYTES,
  megabytesText,
} from "./rules";

// Behaviour and tests never depend on this wording.

const CHARACTER_NAMES: Record<string, string> = {
  " ": "space",
  "\t": "tab",
  "\n": "line break",
  "\r": "line break",
};

function characters(chars: string[] = []): string {
  return [...new Set(chars.map((char) => CHARACTER_NAMES[char] ?? char))].join("  ");
}

export function appLimitText(limit: number | null): string {
  if (limit === null) return "no limit";
  if (limit === 0) return "no apps";
  return limit === 1 ? "1 app" : `${limit} apps`;
}

export function dotMoveText(move: DotMove): string {
  return `${move.file} will be moved to ${move.to} on install.`;
}

export function coreMoveText(move: CoreMove): string {
  return `${move.folder} will be installed to ${move.to} on the install drive.`;
}

export function problemMessage(problem: Problem): string {
  const { min, max, limit = null } = problem;
  switch (problem.code) {
    case "username.invalidCharacters":
      return `A username cannot use: ${characters(problem.chars)}`;
    case "username.length":
      return `The username must be ${min} to ${max} characters.`;
    case "username.fixed":
      return "Your username is already set. It cannot be changed.";
    case "username.taken":
      return "That username is taken.";
    case "version.invalidCharacters":
      return `A version cannot use: ${characters(problem.chars)}`;
    case "version.length":
      return `The version must be ${min} to ${max} characters.`;
    case "release.waiting":
      return `Version ${problem.names?.join(", ")} waits for its release date. Delete it first, or give this release the same date or a later one.`;
    case "release.newerFirst":
      return `Version ${problem.names?.join(", ")} is newer and comes out before that. This release must not come out after it.`;
    case "release.isOut":
      return "This release is out, so its date cannot change.";
    case "version.taken":
      return "This app already has a release with this version, or had one that was deleted.";
    case "title.invalidCharacters":
      return `The title cannot use: ${characters(problem.chars)}`;
    case "title.length":
      return `The title must be ${min} to ${max} characters.`;
    case "keyName.invalidCharacters":
      return `The key name cannot use: ${characters(problem.chars)}`;
    case "keyName.length":
      return `The key name must be ${min} to ${max} characters.`;
    case "description.invalidCharacters":
      return `The description cannot use: ${characters(problem.chars)}`;
    case "description.length":
      return `The description must be ${max} characters or fewer.`;
    case "tags.invalidCharacters":
      return `Tags cannot use: ${characters(problem.chars)}`;
    case "tags.length":
      return `The tags must be ${max} characters or fewer in total, with a # for each and a space between.`;
    case "changelog.invalidCharacters":
      return `The changelog cannot use: ${characters(problem.chars)}`;
    case "changelog.length":
      return `The changelog must be ${max} characters or fewer.`;
    case "installDir.drive":
      return "The install directory cannot have a drive letter or a colon.";
    case "installDir.invalidCharacters":
      return `The install directory cannot use: ${characters(problem.chars)}`;
    case "installDir.dots":
      return "The install directory cannot have . or .. in its path.";
    case "installDir.partEnd":
      return "A directory name in the install directory cannot end with a dot or a space.";
    case "installDir.banned":
      return `The install directory cannot be / or be in ${INSTALL_DIR_BANNED.slice(1).join(", ")}.`;
    case "installDir.length":
      return `The install directory must be ${max} characters or fewer.`;
    case "installDir.missing":
      return "Enter an install directory.";
    case "alias.invalidCharacters":
      return `An alias cannot use: ${characters(problem.chars)}`;
    case "alias.length":
      return `An alias must be ${min} to ${max} characters.`;
    case "alias.isAppId":
      return "That alias is the id of an app, or of a deleted app.";
    case "alias.taken":
      return "Another alias already has that name.";
    case "alias.notFound":
      return "This app has no such alias.";
    case "alias.reserved":
      return "That alias is reserved by the site. Choose another.";
    case "category.invalidCharacters":
      return `A category slug or name cannot use: ${characters(problem.chars)}`;
    case "category.length":
      return `A category slug or name must be ${min} to ${max} characters.`;
    case "category.reserved":
      return "That slug is a page of the site. Choose another.";
    case "category.appIdForm":
      return "A slug cannot be 6 letters and digits: that is the form of an app id. Use another length, or add a hyphen.";
    case "category.taken":
      return "Another category has that slug, or had it before it was deleted.";
    case "category.notFound":
      return "Category not found.";
    case "category.missing":
      return "Choose at least one category.";
    case "category.specificity":
      return `The specificity must be a whole number from 0 to ${max}.`;
    case "category.parent":
      return "The parent must be another category that is top-level and not deleted.";
    case "category.hasSubcategories":
      return "This category has sub-categories. Delete them or change their parent first.";
    case "releaseDate.invalid":
      return "The release date is not a real date and time.";
    case "feature.notFound":
      return "There is no such feature.";
    case "feature.articleLength":
      return `The article must be ${min} to ${max} characters.`;
    case "feature.publishInvalid":
      return "The publish time is not a real time.";
    case "feature.publishPast":
      return "The publish time cannot be in the past. Leave it empty to publish now.";
    case "feature.lastLive":
      return "This is the only live feature. Publish another feature first.";
    case "terms.notFound":
      return "There is no such T&C version.";
    case "terms.textLength":
      return `The text must be ${min} to ${max} characters.`;
    case "terms.live":
      return "This version is live, so it cannot change. Write a new version instead.";
    case "terms.notAccepted":
      return "You must accept the terms and conditions.";
    case "terms.notCurrent":
      return "A newer version of the terms and conditions is live. Read it, then accept it.";
    case "motd.notFound":
      return "There is no such message.";
    case "motd.invalidCharacters":
      return `The message cannot use: ${characters(problem.chars)}`;
    case "motd.length":
      return `The message must be ${min} to ${max} characters.`;
    case "file.missing":
      return "Choose a zip file to upload.";
    case "file.tooLarge":
      return `The file is larger than ${megabytesText(problem.max ?? MAX_UPLOAD_BYTES)}.`;
    case "file.notZip":
      return "The file is not a readable zip. It can be damaged, cut short, or not a zip.";
    case "file.incompatible":
      return "A Next cannot install this zip.";
    case "file.badNames":
      return `These names in the zip use characters a Next cannot use (only printable ASCII, without " * < > ? | ~), or have a part that ends with a dot or a space: ${(problem.names ?? []).join(", ")}`;
    case "file.twoNames":
      return `These entries in the zip carry a second, Unicode name that differs from their own. The Next uses only their own name: ${(problem.names ?? []).join(", ")}`;
    case "file.unpackedTooLarge":
      return `The files in the zip add up to more than ${MAX_UNPACKED_TEXT} unpacked.`;
    case "file.macFiles":
      return `The zip has macOS files that the Next does not need (__MACOSX/, .DS_Store, ._ files). Make the zip again without them: ${(problem.names ?? []).join(", ")}`;
    case "file.oneDirectory":
      return `All files in the zip are in one directory, ${(problem.names ?? []).join("")}. Put the files at the root of the zip, not in a directory.`;
    case "file.installEmpty":
      return "The zip has only dot commands and cores at its root. SPUN moves them to C:/dot and /machines, which leaves the app's own directory empty. Add the app's own files.";
    case "file.dotCommandTaken":
      return `The zip has dot commands at its root whose names are reserved: ${(problem.names ?? []).join(", ")}`;
    case "file.dotNameEnd":
      return `These dot commands at the root of the zip have names that end with a dot or a space: ${(problem.names ?? []).join(", ")}`;
    case "dotOverride.taken":
      return "This app already has an override for that name.";
    case "file.coreNameTaken":
      return `The zip has cores at its root whose names are reserved: ${(problem.names ?? []).join(", ")}`;
    case "file.coreNameEnd":
      return `These cores at the root of the zip have names that end with a dot or a space: ${(problem.names ?? []).join(", ")}`;
    case "coreOverride.taken":
      return "This app already has an override for that core name.";
    case "dotOverride.notFound":
      return "The app has no override for this dot command name.";
    case "coreOverride.notFound":
      return "The app has no override for this core name.";
    case "reservedName.notFound":
      return "This name is not in the list of reserved names.";
    case "dotName.missing":
      return "Enter a dot command name, without .dot.";
    case "coreName.missing":
      return "Enter a core name, without .core.";
    case "dotName.invalidCharacters":
    case "coreName.invalidCharacters":
      return "A name cannot have / or \\ in it.";
    case "dotName.length":
    case "coreName.length":
      return `A name can have at most ${max} characters.`;
    case "dotName.nameEnd":
    case "coreName.nameEnd":
      return "A name cannot end with a dot or a space.";
    case "reservedName.taken":
      return "That name is reserved already.";
    case "address.denied":
      return "SPUN does not take requests from your address.";
    case "addressRule.invalid":
      return "Enter an IP address or a network, such as 203.0.113.7 or 2001:db8::/32.";
    case "addressRule.taken":
      return "That network has a rule already.";
    case "addressRule.notFound":
      return "Rule not found.";
    case "addressRule.own":
      return "That would deny the address you use now.";
    case "addressRule.noteLength":
      return `A note can have at most ${max} characters.`;
    case "ipRefusal.notFound":
      return "This limit has not refused this address.";
    case "screenshot.missing":
      return "Choose an image file to upload.";
    case "screenshot.tooLarge":
      return `The image is larger than ${MAX_SCREENSHOT_TEXT}.`;
    case "screenshot.notImage":
      return "The file is not a PNG, JPEG, GIF or WebP image that the CMS can read.";
    case "screenshot.badNxi":
      return "An NXI file must be 49,664 bytes (256×192) or 82,432 bytes (320×256), with its palette first.";
    case "screenshot.tooManyPixels":
      return `The image is larger than ${MAX_IMAGE_PIXELS_TEXT}. A screenshot needs no more than 320×256.`;
    case "upload.tooMany":
      return `You can upload ${max} files an hour, releases and screenshots together. Try again in ${Math.ceil((problem.wait ?? 60) / 60)} minutes.`;
    case "screenshot.notFound":
      return "Screenshot not found.";
    case "app.notFound":
      return "App not found.";
    case "app.limitReached":
      return limit === 0
        ? "You cannot publish apps."
        : `You can publish up to ${appLimitText(limit)}.`;
    case "app.releasesFull":
      return `This app has reached the maximum of ${max} releases.`;
    case "release.notFound":
      return "Release not found.";
    case "depends.self":
      return "An app cannot depend on itself.";
    case "depends.unknown":
      return `These are not app ids of apps on SPUN: ${(problem.names ?? []).join(", ")}`;
    case "depends.tooMany":
      return `An app can have at most ${max} dependencies.`;
    case "minCore.format":
      return "Enter the core version as major.minor.sub, for example 3.01.10.";
    case "minCore.range":
      return "The major and minor numbers go from 0 to 15, and the sub number from 0 to 255.";
    case "visibility.unknown":
      return "Choose listed, unlisted or secret.";
    case "limit.notNumber":
      return "Enter a whole number.";
    case "limit.missing":
      return "Enter the number of apps this user can publish.";
    case "uploadLimit.missing":
      return "Enter the largest zip size, in MB, that this user can upload.";
    case "uploadLimit.range":
      return `Enter a whole number of MB from ${problem.min} to ${problem.max}.`;
    case "requestLimit.missing":
      return "Enter the number of API and MCP requests a minute that this user can make.";
    case "uploadRate.missing":
      return "Enter the number of uploads an hour that this user can make.";
    case "user.notFound":
      return "User not found.";
    case "admin.lastAdmin":
      return "This is the only admin. Make another user an admin first.";
    case "admin.webOnly":
      return "Only the web pages under /admin can make a user an admin, or enable, disable or delete a user who is one.";
    case "api.badKey":
      return "The API key is unknown or deleted, or its user cannot publish.";
    case "api.badSignature":
      return "The signature does not match the request.";
    case "api.oldRequest":
      return "The timestamp is more than 5 minutes from the server's time.";
    case "api.nonceUsed":
      return "This nonce was already used. Make a new one for each request.";
    case "api.missingHeader":
      return "A request needs the headers X-SPUN-Key, X-SPUN-Timestamp, X-SPUN-Nonce and X-SPUN-Signature, each in its form.";
    case "api.bodyTooLarge":
      return `The request body is larger than ${max} bytes.`;
    case "api.lengthRequired":
      return "The request has a body but no Content-Length header.";
    case "api.tooManyRequests":
      return "Too many requests. Wait for the time in the Retry-After header.";
    case "api.termsNotAccepted":
      return "The key's user has not accepted the current terms and conditions. Accept them on the web, at /terms.";
    case "oauth.badRequest":
      return "The request is missing a parameter, or has one more than once.";
    case "oauth.unknownClient":
      return "SPUN does not know this client. Register it again.";
    case "oauth.clientMetadata":
      return `The client metadata is not valid. It needs redirect_uris with 1 to ${max} URLs, and only the code grant with no client secret.`;
    case "oauth.clientTooLarge":
      return `The client metadata is too large: its client_id would be over ${max} characters. Register fewer or shorter redirect URIs, or a shorter client_name.`;
    case "oauth.contentType":
      return "The request body has the wrong Content-Type. /oauth/token takes application/x-www-form-urlencoded, and /oauth/register takes application/json.";
    case "oauth.badRedirectUri":
      return "Each redirect URI must be an http URL on localhost, 127.0.0.1 or [::1], with no fragment.";
    case "oauth.redirectUri":
      return "The redirect URI is not one that the client registered.";
    case "oauth.responseType":
      return "SPUN supports only response_type=code.";
    case "oauth.pkce":
      return "The request needs PKCE with code_challenge_method=S256, and the code verifier must match the challenge.";
    case "oauth.resource":
      return "The resource must be the URL of SPUN's MCP server.";
    case "oauth.grantType":
      return "SPUN supports only the authorization_code and refresh_token grants.";
    case "oauth.badGrant":
      return "The code or refresh token is unknown, used, expired or revoked, or belongs to another client.";
    case "oauth.denied":
      return "The user did not allow the connection.";
    case "mcp.noToken":
      return "The request needs an access token in the Authorization header: Bearer <token>. Get one with the OAuth flow that the resource_metadata URL describes.";
    case "mcp.badToken":
      return "The access token is unknown, expired or revoked, or its user cannot publish. Refresh it, or connect again.";
    case "mcp.origin":
      return "SPUN's MCP server does not take requests from web pages: a request with an Origin header is refused.";
    case "mcp.internal":
      return "SPUN had an internal error. Try again later.";
    case "upload.badTicket":
      return "The upload URL is unknown, used or expired, its user cannot publish, or the client that got it was disconnected. Each URL works for one upload only. Get a new one with upload_release or upload_screenshot.";
  }
}
