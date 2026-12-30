import { randomBytes, randomUUID } from "node:crypto";
import type * as fs from "node:fs";
import * as path from "node:path";
import {
  Server,
  log,
  type Answer,
  type ServerClass,
  type Session,
} from "../../vendor/NBNtools/server/src/index.js";
import {
  CATEGORY_PAGE_SIZE,
  FIND_PAGE_SIZE,
  HAVE_MAX,
  INFO_CATEGORIES_MAX,
  INFO_PAGE_SIZE,
  LIST_PAGE_SIZE,
  LOG_ROWS_MAX,
  namedFile,
  pageCount,
  parseAppName,
  parseCategorySlug,
  parseLog,
  parsePage,
  parseAppId,
  parseSerial,
  SYNC_PAGE_SIZE,
  zipRelease,
  type AppId,
  type Catalogue,
} from "./catalogue.js";
import {
  encodeCategories,
  encodeChangelog,
  encodeDepends,
  encodeDone,
  encodeError,
  encodeFind,
  encodeInfo,
  encodeMotd,
  encodeNonce,
  encodeSync,
  encodeVars,
} from "./codec.js";
import type { Addresses } from "./addresses.js";
import { LoginLimit } from "./loginlimit.js";
import { syncMyApps, type SyncResult } from "./myapps.js";
import type { NbnidCheck } from "./nbnid.js";

const KEY_ID_RE = /^[0-9a-f]{16}$/;
const MAC_RE = /^[0-9a-f]{64}$/;

// The alias of .spun's own app on its server, as the CMS's front page finds it.
const SPUN_ALIAS = "spun";

export class SPUNServer extends Server {
  private readonly catalogue: Catalogue;
  private download: { id: AppId; serial: number } | null = null;
  private readonly connectionId = randomUUID();
  private logRows = 0;
  // The release of the last zip GET or SPDEPS. A LOG baddep names one of its dependencies.
  private lastGot: { id: AppId; serial: number; depends?: readonly AppId[] } | null = null;
  private readonly badDeps = new Set<string>();
  private readonly check: NbnidCheck | null;
  private readonly loginLimit: LoginLimit;
  private readonly addresses: Addresses | null;
  // The last SPAUTH, until an SPSIGN uses it.
  private challenge: { keyId: string; nonce: string } | null = null;
  private userId: string | null = null;
  private have = new Set<AppId>();
  // The answer of the last SPSYNC, for its other pages. The next SPHAVE starts a new list.
  private synced: SyncResult | null = null;

  constructor(
    session: Session,
    catalogue: Catalogue,
    check: NbnidCheck | null,
    loginLimit: LoginLimit,
    addresses: Addresses | null,
  ) {
    super(session);
    this.catalogue = catalogue;
    this.check = check;
    this.loginLimit = loginLimit;
    this.addresses = addresses;
  }

  public override async command(cmd: string, params: readonly string[]): Promise<Answer> {
    switch (cmd) {
      case "SPFIND":
        return { bytes: await this.find(params) };
      case "SPLIST":
        return { bytes: await this.list(params) };
      case "SPCATS":
        return { bytes: await this.categories(params) };
      case "SPCAT":
        return { bytes: await this.inCategory(params) };
      case "SPINFO":
        return { bytes: await this.info(params) };
      case "SPCLOG":
        return { bytes: await this.changelog(params) };
      case "SPDEPS":
        return { bytes: await this.depends(params) };
      case "SPAUTH":
        return { bytes: this.challengeKey(params) };
      case "SPSIGN":
        return { bytes: await this.logIn(params) };
      case "SPHAVE":
        return { bytes: this.addHave(params) };
      case "SPSYNC":
        return { bytes: await this.sync(params) };
      case "SPADD":
        return { bytes: await this.saveApp(params) };
      case "SPSTOP":
        return { bytes: await this.stopApp(params) };
      case "SPVARS":
        return { bytes: await this.vars() };
      case "SPMOTD":
        return { bytes: await this.motd(params) };
      case "LOG":
        await this.clientLog(params);
        return { bytes: new Uint8Array() };
      default:
        return super.command(cmd, params);
    }
  }

  // A file of an app may be asked for by an alias; it is served from the app id's path
  protected override async sendFile(file: string): Promise<Answer> {
    const named = namedFile(path.posix.join(this.currentWorkingDirectory, file).replace(/^\/+/, ""));
    const id = named && (await this.catalogue.resolve(named[1]));
    if (named && id) {
      return super.sendFile(path.posix.relative(this.currentWorkingDirectory, "/" + named[0] + id + named[2]));
    }
    return super.sendFile(file);
  }

  protected override async sendFileDangerous(
    filename: string,
    absFile: string,
    stats: fs.Stats,
  ): Promise<Answer> {
    const release = zipRelease(path.relative(this.session.config.FILEPATH, absFile));
    this.download = release;
    if (release) {
      this.lastGot = release;
    }
    return super.sendFileDangerous(filename, absFile, stats);
  }

  // The client's "!" after the last block is the only sign of a complete
  // transfer: closeFile() also runs when the socket closes.
  protected override async acknowledge(): Promise<Answer> {
    if (this.state === "C" && this.download !== null) {
      const { id, serial } = this.download;
      this.download = null;
      await this.catalogue.countDownload(id, serial);
    }
    return super.acknowledge();
  }

  // LOG never answers, so the client never waits; a failed write only goes to the server's log.
  // A baddep is outside the row limit, so it is kept only once, and only for a dependency of the last got release.
  private async clientLog(params: readonly string[]): Promise<void> {
    const entry = parseLog(params.join(" "));
    if (entry === null || (entry.name !== "baddep" && this.logRows >= LOG_ROWS_MAX)) {
      return;
    }
    try {
      if (entry.name !== "baddep") {
        this.logRows++;
      } else if (!(await this.isBadDep(entry.value))) {
        return;
      }
      await this.catalogue.clientLog({
        connectionId: this.connectionId,
        address: this.session.socket.remoteAddress ?? null,
        ...entry,
      });
    } catch (err) {
      log(err);
    }
  }

  private async isBadDep(value: string): Promise<boolean> {
    const id = parseAppId(value);
    const got = this.lastGot;
    if (id === null || got === null) {
      return false;
    }
    got.depends ??= (await this.catalogue.depends(got.id, got.serial)) ?? [];
    const key = `${got.id} ${got.serial} ${id}`;
    if (this.badDeps.has(key) || !got.depends.includes(id)) {
      return false;
    }
    this.badDeps.add(key);
    return true;
  }

  private async find(params: readonly string[]): Promise<Uint8Array> {
    const page = parsePage(params[0]);
    const text = params.slice(1).join(" ");
    if (page === null || text === "") {
      return encodeError("BadQuery_ERROR");
    }
    const found = await this.catalogue.find(text, (page - 1) * FIND_PAGE_SIZE, FIND_PAGE_SIZE);
    return encodeFind({
      total: found.total,
      page,
      pages: pageCount(found.total, FIND_PAGE_SIZE),
      apps: found.items,
    });
  }

  private async list(params: readonly string[]): Promise<Uint8Array> {
    const page = parsePage(params[0]);
    if (page === null) {
      return encodeError("BadQuery_ERROR");
    }
    const listed = await this.catalogue.list((page - 1) * LIST_PAGE_SIZE, LIST_PAGE_SIZE);
    return encodeFind({
      total: listed.total,
      page,
      pages: pageCount(listed.total, LIST_PAGE_SIZE),
      apps: listed.items,
    });
  }

  private async categories(params: readonly string[]): Promise<Uint8Array> {
    const page = parsePage(params[0]);
    if (page === null) {
      return encodeError("BadQuery_ERROR");
    }
    const listed = await this.catalogue.categories((page - 1) * CATEGORY_PAGE_SIZE, CATEGORY_PAGE_SIZE);
    return encodeCategories({
      total: listed.total,
      page,
      pages: pageCount(listed.total, CATEGORY_PAGE_SIZE),
      categories: listed.items,
    });
  }

  private async inCategory(params: readonly string[]): Promise<Uint8Array> {
    const slug = parseCategorySlug(params[0]);
    const page = params[1] === undefined ? null : parsePage(params[1]);
    if (slug === null || page === null) {
      return encodeError("BadQuery_ERROR");
    }
    const text = params.slice(2).join(" ");
    const found = await this.catalogue.inCategory(slug, text, (page - 1) * FIND_PAGE_SIZE, FIND_PAGE_SIZE);
    if (found === null) {
      return encodeError("BadQuery_ERROR");
    }
    return encodeFind({
      total: found.total,
      page,
      pages: pageCount(found.total, FIND_PAGE_SIZE),
      apps: found.items,
    });
  }

  private async appId(param: string | undefined): Promise<AppId | null> {
    const name = parseAppName(param ?? "");
    return name === null ? null : this.catalogue.resolve(name);
  }

  private async info(params: readonly string[]): Promise<Uint8Array> {
    const id = await this.appId(params[0]);
    if (id === null) {
      return encodeError("NoApp_ERROR");
    }
    const page = parsePage(params[1]);
    if (page === null) {
      return encodeError("BadQuery_ERROR");
    }
    const app = await this.catalogue.app(id);
    if (app === null) {
      return encodeError("NoApp_ERROR");
    }
    const releases = await this.catalogue.releases(id, (page - 1) * INFO_PAGE_SIZE, INFO_PAGE_SIZE);
    return encodeInfo({
      app: { ...app, categories: app.categories.slice(0, INFO_CATEGORIES_MAX) },
      total: releases.total,
      page,
      pages: pageCount(releases.total, INFO_PAGE_SIZE),
      releases: releases.items,
    });
  }

  private async changelog(params: readonly string[]): Promise<Uint8Array> {
    const id = await this.appId(params[0]);
    if (id === null) {
      return encodeError("NoApp_ERROR");
    }
    const serial = parseSerial(params[1]);
    if (serial === null) {
      return encodeError("BadQuery_ERROR");
    }
    if ((await this.catalogue.app(id)) === null) {
      return encodeError("NoApp_ERROR");
    }
    const release = await this.catalogue.changelog(id, serial);
    if (release === null) {
      return encodeError("NoRelease_ERROR");
    }
    return encodeChangelog(release);
  }

  private async depends(params: readonly string[]): Promise<Uint8Array> {
    const id = await this.appId(params[0]);
    if (id === null) {
      return encodeError("NoApp_ERROR");
    }
    const serial = parseSerial(params[1]);
    if (serial === null) {
      return encodeError("BadQuery_ERROR");
    }
    const ids = await this.catalogue.depends(id, serial);
    if (ids === null) {
      return encodeError("NoRelease_ERROR");
    }
    this.lastGot = { id, serial, depends: ids };
    return encodeDepends(ids);
  }

  private async vars(): Promise<Uint8Array> {
    const latest = await this.catalogue.latestMotd();
    return encodeVars(latest === null ? {} : { MOTD: String(latest) });
  }

  private async motd(params: readonly string[]): Promise<Uint8Array> {
    const serial = params[0] === undefined ? await this.catalogue.latestMotd() : parseSerial(params[0]);
    if (serial === null && params[0] !== undefined) {
      return encodeError("BadQuery_ERROR");
    }
    const motd = serial === null ? null : await this.catalogue.motd(serial);
    return motd === null ? encodeError("No MOTD") : encodeMotd(motd);
  }

  private challengeKey(params: readonly string[]): Uint8Array {
    this.challenge = null;
    if (this.check === null) {
      return encodeError("LoginUnavailable_ERROR");
    }
    const keyId = params[0] ?? "";
    if (!KEY_ID_RE.test(keyId)) {
      return encodeError("BadQuery_ERROR");
    }
    const nonce = randomBytes(16).toString("hex");
    this.challenge = { keyId, nonce };
    return encodeNonce(nonce);
  }

  // The challenge is gone before the check, so each nonce works once, whatever the answer.
  private async logIn(params: readonly string[]): Promise<Uint8Array> {
    const challenge = this.challenge;
    this.challenge = null;
    if (this.check === null) {
      return encodeError("LoginUnavailable_ERROR");
    }
    const mac = params[0] ?? "";
    if (!MAC_RE.test(mac)) {
      return encodeError("BadQuery_ERROR");
    }
    if (challenge === null) {
      return encodeError("NotLoggedIn_ERROR");
    }
    const address = this.session.socket.remoteAddress ?? "";
    if (this.addresses?.action(address) !== "allow" && !this.loginLimit.begin(address)) {
      this.addresses?.addRefusal(address, "login");
      return encodeError("LoginUnavailable_ERROR");
    }
    const result = await this.check({ id: challenge.keyId, nonce: challenge.nonce, mac, address });
    if (result === "refused") {
      return encodeError("LoginRefused_ERROR");
    }
    if (result === "unavailable") {
      this.loginLimit.passed(address);
      return encodeError("LoginUnavailable_ERROR");
    }
    const userId = await this.catalogue.userOf(result.sub);
    if (userId === null) {
      return encodeError("LoginUnavailable_ERROR");
    }
    this.loginLimit.passed(address);
    this.userId = userId;
    this.have = new Set();
    this.synced = null;
    return encodeDone();
  }

  private addHave(params: readonly string[]): Uint8Array {
    if (this.userId === null) {
      return encodeError("NotLoggedIn_ERROR");
    }
    if (this.synced !== null) {
      this.synced = null;
      this.have = new Set();
    }
    for (const id of params.flatMap((value) => parseAppId(value) ?? [])) {
      if (this.have.size >= HAVE_MAX && !this.have.has(id)) {
        return encodeError("BadQuery_ERROR");
      }
      this.have.add(id);
    }
    return encodeDone();
  }

  // Page 1 does the work. The other pages come from the same result.
  private async sync(params: readonly string[]): Promise<Uint8Array> {
    if (this.userId === null) {
      return encodeError("NotLoggedIn_ERROR");
    }
    const page = parsePage(params[0]);
    if (page === null || (page > 1 && this.synced === null)) {
      return encodeError("BadQuery_ERROR");
    }
    if (page === 1 || this.synced === null) {
      const spun = parseAppName(SPUN_ALIAS);
      const selfId = spun && (await this.catalogue.resolve(spun));
      this.synced = await syncMyApps(this.catalogue, this.userId, this.have, selfId);
    }
    const { removed, missing } = this.synced;
    const start = (page - 1) * SYNC_PAGE_SIZE;
    const end = start + SYNC_PAGE_SIZE;
    const total = removed.length + missing.length;
    return encodeSync({
      total,
      page,
      pages: pageCount(total, SYNC_PAGE_SIZE),
      removed: removed.slice(start, end),
      missing: missing.slice(Math.max(0, start - removed.length), Math.max(0, end - removed.length)),
    });
  }

  private async saveApp(params: readonly string[]): Promise<Uint8Array> {
    if (this.userId === null) {
      return encodeError("NotLoggedIn_ERROR");
    }
    const id = await this.appId(params[0]);
    return id !== null && (await this.catalogue.saveApp(this.userId, id)) ? encodeDone() : encodeError("NoApp_ERROR");
  }

  private async stopApp(params: readonly string[]): Promise<Uint8Array> {
    if (this.userId === null) {
      return encodeError("NotLoggedIn_ERROR");
    }
    const id = await this.appId(params[0]);
    if (id === null) {
      return encodeError("NoApp_ERROR");
    }
    await this.catalogue.stopApp(this.userId, id);
    return encodeDone();
  }
}

// startServer() constructs the server class with the session only.
export const spunServer = (
  catalogue: Catalogue,
  check: NbnidCheck | null = null,
  addresses: Addresses | null = null,
): ServerClass => {
  const loginLimit = new LoginLimit();
  return class extends SPUNServer {
    constructor(session: Session) {
      super(session, catalogue, check, loginLimit, addresses);
    }
  };
};
