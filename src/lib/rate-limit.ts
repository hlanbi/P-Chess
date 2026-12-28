import crypto from "crypto";
import type { NextRequest } from "next/server";

/**
 * Bounded in-memory sliding-window rate limiter to protect API endpoints
 * from brute-force and resource exhaustion (OWASP A04 / A07).
 * Includes automatic expiration pruning and hard capacity cap to prevent OOM.
 */

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 5_000;
const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

function pruneBuckets(now: number): void {
  if (buckets.size < MAX_BUCKETS) return;

  buckets.forEach((bucket, key) => {
    if (now > bucket.resetAt) {
      buckets.delete(key);
    }
  });

  // If still at capacity after purging expired keys, evict oldest inserted keys (FIFO)
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (!oldestKey) break;
    buckets.delete(oldestKey);
  }
}

export function checkRateLimit(
  key: string,
  maxRequests: number = 30,
  windowMs: number = 60_000
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now > existing.resetAt) {
    if (existing) {
      buckets.delete(key);
    }
    pruneBuckets(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: maxRequests - 1,
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: maxRequests - existing.count,
    retryAfterSeconds: Math.ceil((existing.resetAt - now) / 1000),
  };
}

export function getRateLimitBucketCount(): number {
  return buckets.size;
}

export function clearRateLimitBucketsForTest(): void {
  buckets.clear();
}

/**
 * Extracts client IP safely.
 * Prioritizes authoritative reverse-proxy headers (x-vercel-forwarded-for, x-real-ip)
 * to prevent trivial X-Forwarded-For spoofing (CWE-348).
 */
export function getClientIp(req: NextRequest): string {
  // Authoritative edge header set by Vercel (cannot be spoofed by client)
  const vercelForwarded = req.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 64);
  }

  const trustProxy =
    process.env.TRUST_PROXY === "1" || Boolean(process.env.VERCEL);

  if (trustProxy) {
    const forwarded = req.headers.get("x-forwarded-for");
    if (forwarded) {
      const parts = forwarded
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        return parts[parts.length - 1].slice(0, 64);
      }
    }
  }

  return "local";
}

/**
 * Generates a URL-safe unique slug for a BotProfile.
 */
export function createSafeSlug(displayName: string): string {
  const base = displayName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  const rand = crypto.randomBytes(4).toString("hex");
  return `${base || "clone"}-${rand}`;
}
