import { NextResponse, type NextRequest } from "next/server";

/**
 * Lightweight gate: unauthenticated requests to application pages are redirected to /login.
 * The session signature and role permissions are verified server-side in every page and action.
 */
export function proxy(request: NextRequest) {
  const has = request.cookies.has("ff_session");
  const { pathname } = request.nextUrl;
  if (!has && pathname !== "/login") {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|ico|webp)$|login).*)"],
};
