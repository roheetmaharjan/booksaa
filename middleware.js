import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth-session";

const blockedIPs = ["123.45.67.89"];
const validApiKey = process.env.API_KEY;

// Anything with a file extension is a static asset (image, css, js, font,
// etc.) regardless of which folder under /public it lives in. This is the
// key fix: enumerating folder prefixes (/images, /uploads, ...) misses any
// file sitting directly in the public root (e.g. /logo.png), because a
// root-level file doesn't start with any of those prefixes yet still
// matches the `/:slug` matcher pattern below.
const STATIC_FILE = /\.[^/]+$/;

function getClientIp(request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) return forwardedFor.split(",")[0].trim();
  return request.headers.get("x-real-ip") || request.ip || "unknown";
}

const PROFESSIONAL_HOME = "/professional";

// APIs a professional session may call. The team APIs check the professional's Team
// permissions in their handlers (lib/team-access.js); everything else stays owner-only.
const PROFESSIONAL_API_PREFIXES = [
  "/api/auth",
  "/api/professional-portal",
  "/api/professionals",
  "/api/businesses/access-levels",
  "/api/professional-roles",
];

function isUnderPath(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isProfessionalApiPath(pathname) {
  return PROFESSIONAL_API_PREFIXES.some((prefix) => isUnderPath(pathname, prefix));
}

function isPublicPath(pathname) {
  return (
    pathname === "/" ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/business-signup") ||
    pathname.startsWith("/book") ||
    pathname.startsWith("/pay") ||
    pathname === "/home" ||
    pathname.startsWith("/home/") ||
    pathname.startsWith("/pricing") ||
    pathname.startsWith("/contact") ||
    pathname.startsWith("/why-booksaa") ||
    pathname.startsWith("/features") ||
    pathname.startsWith("/industries") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/public") ||
    pathname === "/api/location-search"
  );
}

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  // Framework internals, static files anywhere under /public (by extension,
  // not by folder name), and well-known root files.
  if (
    pathname.startsWith("/_next") ||
    STATIC_FILE.test(pathname) ||
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt" ||
    pathname === "/manifest.json"
  ) {
    return NextResponse.next();
  }

  // Allow public pages and APIs to run without a session.
  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const ip = getClientIp(request);
  if (blockedIPs.includes(ip)) {
    return NextResponse.json({ error: "Blocked IP" }, { status: 403 });
  }

  const apiKey = request.headers.get("x-api-key");
  if (apiKey && apiKey === validApiKey) {
    return NextResponse.next();
  }

  // Allow auth endpoints/pages to run without a session
  if (pathname.startsWith("/api/auth") || pathname.startsWith("/auth")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  // Not logged in
  if (!session) {
    if (pathname.startsWith("/api")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("url", `${pathname}${request.nextUrl.search}`);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete(AUTH_COOKIE_NAME);
    return response;
  }

  // Already logged in, trying to access /auth/login
  if (pathname === "/auth/login") {
    const url = request.nextUrl.clone();
    if (session.role === "ADMIN") url.pathname = "/admin";
    else if (session.role === "CUSTOMER") url.pathname = "/customer";
    else if (session.role === "PROFESSIONAL") url.pathname = PROFESSIONAL_HOME;
    return NextResponse.redirect(url);
  }

  // Professionals only reach their portal. Route handlers still check the
  // professional against the database (lib/professional-session.js).
  if (session.role === "PROFESSIONAL") {
    if (pathname.startsWith("/api")) {
      if (!isProfessionalApiPath(pathname)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      return NextResponse.next();
    }
    if (!isUnderPath(pathname, PROFESSIONAL_HOME)) {
      return NextResponse.redirect(new URL(PROFESSIONAL_HOME, request.url));
    }
    return NextResponse.next();
  }
  if (isUnderPath(pathname, PROFESSIONAL_HOME)) {
    return NextResponse.redirect(new URL("/auth/login", request.url));
  }

  // Role-based protection
  if (
    pathname.startsWith("/api") &&
    !["ADMIN", "VENDOR", "CUSTOMER"].includes(session.role)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (pathname.startsWith("/admin") && session.role !== "ADMIN") {
    return NextResponse.redirect(new URL("/auth/login", request.url));
  }
  if (pathname.startsWith("/customer") && session.role !== "CUSTOMER") {
    return NextResponse.redirect(new URL("/auth/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|manifest\\.json).*)',
  ],
};