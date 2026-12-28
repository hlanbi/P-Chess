import { NextRequest, NextResponse } from "next/server";
import type { RateLimitResult } from "./rate-limit";

export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
} as const;

export const MAX_GAMES_PER_USER = 250;
export const MAX_CHALLENGES_PER_BOT = 500;
export const MAX_EXTERNAL_PGN_BYTES = 2 * 1024 * 1024; // 2 MB

export type SecurityEventName =
  | "auth_login_failed"
  | "auth_password_change_denied"
  | "rate_limit_exceeded"
  | "csrf_origin_blocked"
  | "challenge_anticheat_rejected"
  | "games_bulk_deleted"
  | "storage_quota_reached";

/**
 * Emits a structured JSON security audit log (OWASP A09) without leaking secrets or raw passwords.
 */
export function logSecurityEvent(
  event: SecurityEventName,
  details: Record<string, string | number | boolean | null | undefined>
): void {
  try {
    console.warn(
      JSON.stringify({
        type: "SECURITY_EVENT",
        event,
        timestamp: new Date().toISOString(),
        ...details,
      })
    );
  } catch {
    // Never break request handling due to logging serialization
  }
}

/**
 * Defense-in-depth CSRF check for state-changing API endpoints (POST/PATCH/DELETE).
 * Rejects cross-site browser requests via Sec-Fetch-Site and Origin/Host validation.
 */
export function assertSameOrigin(req: NextRequest): NextResponse | null {
  const secFetchSite = req.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    logSecurityEvent("csrf_origin_blocked", {
      reason: "sec-fetch-site",
      secFetchSite,
      path: req.nextUrl?.pathname ?? "unknown",
    });
    return NextResponse.json(
      { error: "Cross-site request blocked." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const origin = req.headers.get("origin");
  if (!origin) {
    // Non-browser clients (curl/tests) or same-origin requests without Origin header
    return null;
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    logSecurityEvent("csrf_origin_blocked", {
      reason: "malformed-origin",
      path: req.nextUrl?.pathname ?? "unknown",
    });
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const allowedHosts = new Set<string>();
  const reqHost = (
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (reqHost) allowedHosts.add(reqHost);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      allowedHosts.add(new URL(appUrl).host.toLowerCase());
    } catch {
      // Ignore malformed env URL
    }
  }

  if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
    logSecurityEvent("csrf_origin_blocked", {
      reason: "origin-mismatch",
      originHost,
      expectedHost: reqHost || "unknown",
      path: req.nextUrl?.pathname ?? "unknown",
    });
    return NextResponse.json(
      { error: "Cross-origin request forbidden." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  return null;
}

/**
 * Standard 429 response with Retry-After header and structured audit logging.
 */
export function rateLimitExceededResponse(
  rl: RateLimitResult,
  message: string,
  meta: { route: string; ip?: string; userId?: string }
): NextResponse {
  logSecurityEvent("rate_limit_exceeded", {
    route: meta.route,
    ip: meta.ip,
    userId: meta.userId,
    retryAfterSeconds: rl.retryAfterSeconds,
  });
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: {
        ...PRIVATE_NO_STORE_HEADERS,
        "Retry-After": String(rl.retryAfterSeconds),
      },
    }
  );
}

/**
 * Safe JSON.parse wrapper preventing a corrupted database JSON blob from causing a 500 DoS.
 */
export function safeJsonParse<T>(
  raw: string | null | undefined,
  fallback: T
): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}
