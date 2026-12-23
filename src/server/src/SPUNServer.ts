import { randomUUID } from "node:crypto";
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
  zipRelease,
  type AppId,
  type Catalogue,
} from "./catalogue.js";
import { encodeCategories, encodeChangelog, encodeDepends, encodeError, encodeFind, encodeInfo } from "./codec.js";

export class SPUNServer extends Server {
  private readonly catalogue: Catalogue;
  private download: { id: AppId; serial: number } | null = null;
  private readonly connectionId = randomUUID();
  private logRows = 0;
  // The release of the last zip GET or SPDEPS. A LOG baddep names one of its dependencies.
  private lastGot: { id: AppId; serial: number; depends?: readonly AppId[] } | null = null;
  private readonly badDeps = new Set<string>();

  constructor(session: Session, catalogue: Catalogue) {
    super(session);
    this.catalogue = catalogue;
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
}

// startServer() constructs the server class with the session only.
export const spunServer = (catalogue: Catalogue): ServerClass =>
  class extends SPUNServer {
    constructor(session: Session) {
      super(session, catalogue);
    }
  };
