import { NextResponse, type NextRequest } from "next/server";
import { clientIpFrom } from "@/lib/clientip";
import { isDenied } from "@/lib/iprules";
import { problemMessage } from "@/lib/messages";

function markdownPath(pathname: string): string {
  const page = pathname.slice(0, -".md".length);
  return page === "/index" ? "/md" : `/md${page}`;
}

// With no matcher, this runs on every request, so a denied address gets nothing.
// The admin gate is cookie-only; requireAdmin() does the real check.
export async function proxy(request: NextRequest) {
  if (await isDenied(clientIpFrom(request.headers.get("x-forwarded-for")))) {
    return new NextResponse(`${problemMessage({ code: "address.denied" })}\n`, {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const { pathname } = request.nextUrl;
  if (pathname.endsWith(".md")) {
    const url = request.nextUrl.clone();
    url.pathname = markdownPath(pathname);
    return NextResponse.rewrite(url);
  }
  if (pathname !== "/admin" && !pathname.startsWith("/admin/")) {
    return NextResponse.next();
  }
  const hasSession =
    request.cookies.has("authjs.session-token") ||
    request.cookies.has("__Secure-authjs.session-token");
  if (!hasSession) {
    return new NextResponse(null, { status: 404 });
  }
  return NextResponse.next();
}
