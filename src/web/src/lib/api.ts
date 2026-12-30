import "server-only";
import type { NextRequest } from "next/server";
import { apiLimits, checkApiCall, type ApiDeps, type ApiOptions, type ApiUser } from "./apigate";
import { apiKeyUser, serverKey } from "./apikeys";
import { parseAppId, type AppFields, type AppId } from "./apps";
import { clientIpFrom } from "./clientip";
import { addressDeps } from "./iprules";
import type { Problem } from "./problems";
import { claimOnce, countHit } from "./redis";
import { uploadOwnRelease } from "./releases";
import { lineFeeds, parseSerial, parseSlot } from "./rules";
import { uploadOwnScreenshot } from "./screenshots";
import { currentTermsId } from "./terms";

export type ApiContext<P> = { request: NextRequest; user: ApiUser; params: P };

function deps(): ApiDeps {
  return {
    nowMs: () => Date.now(),
    serverKey,
    limits: apiLimits(),
    findKeyUser: apiKeyUser,
    currentTermsId,
    claimOnce,
    count: countHit,
    ...addressDeps,
  };
}

// Next sets X-Forwarded-For to the socket address when a request has none.
export function clientIp(request: NextRequest): string {
  return clientIpFrom(request.headers.get("x-forwarded-for"));
}

export function apiJson(status: number, body: unknown): Response {
  return Response.json(body, { status });
}

export function apiError(status: number, error: Problem, retryAfter?: number): Response {
  const headers = retryAfter === undefined ? undefined : { "Retry-After": String(retryAfter) };
  return Response.json({ error }, { status, headers });
}

export function apiProblem(error: Problem): Response {
  if (error.code === "upload.tooMany") {
    return apiError(429, error, error.wait);
  }
  return apiError(error.code.endsWith(".notFound") ? 404 : 400, error);
}

// A body that is not a JSON object reads as one with no fields, as a form with no fields does.
export async function apiBody(request: NextRequest): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

export async function apiForm(request: NextRequest): Promise<FormData> {
  return request.formData().catch(() => new FormData());
}

export async function apiReleaseUpload(
  userId: string,
  appId: AppId,
  request: NextRequest,
  readForm: () => Promise<FormData> = () => apiForm(request),
): Promise<Response> {
  const result = await uploadOwnRelease(userId, appId, readForm);
  return "error" in result ? apiProblem(result.error) : apiJson(201, { serial: result.serial, dotMoves: result.dotMoves, coreMoves: result.coreMoves });
}

export async function apiScreenshotUpload(user: ApiUser, appId: AppId, slot: number, request: NextRequest): Promise<Response> {
  const result = await uploadOwnScreenshot(user, appId, slot, () => apiForm(request));
  return "error" in result ? apiProblem(result.error) : apiJson(200, { slot, width: result.width });
}

export function apiReleaseParams(params: {
  id: string;
  serial: string;
}): { error: Problem } | { appId: AppId; serial: number } {
  const appId = parseAppId(params.id);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const serial = parseSerial(params.serial);
  return serial ? { appId, serial } : { error: { code: "release.notFound" } };
}

export function apiScreenshotParams(params: {
  id: string;
  slot: string;
}): { error: Problem } | { appId: AppId; slot: number } {
  const appId = parseAppId(params.id);
  if (!appId) {
    return { error: { code: "app.notFound" } };
  }
  const slot = parseSlot(params.slot);
  return slot ? { appId, slot } : { error: { code: "screenshot.notFound" } };
}

const textField = (value: unknown) => (typeof value === "string" ? value : "");

export function apiAppFields(body: Record<string, unknown>): AppFields {
  return {
    title: textField(body.title),
    description: lineFeeds(textField(body.description)),
    installDir: textField(body.installDir),
    minCore: textField(body.minCore),
    categories: Array.isArray(body.categories) ? body.categories.filter((value) => Number.isInteger(value)) : [],
    visibility: textField(body.visibility),
    tags: typeof body.tags === "string" ? body.tags : undefined,
  };
}

export function apiDependsIds(body: Record<string, unknown>): string[] {
  return Array.isArray(body.depends) ? body.depends.filter((value) => typeof value === "string") : [];
}

export function apiRepublishFields(body: Record<string, unknown>): { version: string; changelog: string } {
  return { version: textField(body.version), changelog: textField(body.changelog) };
}

// Only an empty text means now: a body without the date must not put the release out.
export function apiReleaseDate(body: Record<string, unknown>): string {
  return typeof body.releaseDate === "string" ? body.releaseDate : "missing";
}

export function apiChangelog(body: Record<string, unknown>): string {
  return textField(body.changelog);
}

export function apiRoute<P = object>(
  options: ApiOptions,
  handler: (context: ApiContext<P>) => Promise<Response>,
) {
  return async (request: NextRequest, context: { params: Promise<P> }): Promise<Response> => {
    const result = await checkApiCall(
      {
        method: request.method,
        pathWithQuery: request.nextUrl.pathname + request.nextUrl.search,
        ip: clientIp(request),
        header: (name) => request.headers.get(name),
      },
      options,
      deps(),
    );
    if (!result.ok) {
      return apiError(result.status, result.error, result.retryAfter);
    }
    return handler({ request, user: result.user, params: await context.params });
  };
}
