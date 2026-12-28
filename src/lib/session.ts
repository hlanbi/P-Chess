import crypto from "crypto";
import { cookies } from "next/headers";
import { prisma } from "./db";
import type { SessionUserDTO } from "../types/chess";

export const SESSION_COOKIE_NAME = "pchess_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "CRITICAL: SESSION_SECRET environment variable must be at least 32 characters in production."
      );
    }
    return "dev-fallback-secret-do-not-use-in-prod-9876543210";
  }
  return secret;
}

export interface SessionPayload {
  uid: string;
  iat: number;
  exp: number;
  pwdSig?: string;
}

/**
 * Computes a short non-reversible fingerprint of the current passwordHash so that
 * rotating a password immediately invalidates previously issued stateless tokens.
 */
export function computePasswordFingerprint(
  passwordHash?: string | null
): string {
  if (!passwordHash) return "guest";
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(passwordHash)
    .digest("hex")
    .slice(0, 12);
}

export function signSessionToken(
  userId: string,
  passwordHash?: string | null
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    uid: userId,
    iat: now,
    exp: now + SESSION_MAX_AGE_SECONDS,
    pwdSig: computePasswordFingerprint(passwordHash),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encodedPayload, providedSig] = parts;

    const expectedSig = crypto
      .createHmac("sha256", getSessionSecret())
      .update(encodedPayload)
      .digest("base64url");

    const a = Buffer.from(providedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as SessionPayload;

    const now = Math.floor(Date.now() / 1000);
    if (!payload.uid || !payload.exp || payload.exp < now) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split("$");
    if (parts.length !== 3 || parts[0] !== "scrypt") return false;
    const [, salt, keyHex] = parts;
    const derivedKey = crypto.scryptSync(password, salt, 64);
    const keyBuffer = Buffer.from(keyHex, "hex");
    if (derivedKey.length !== keyBuffer.length) return false;
    return crypto.timingSafeEqual(derivedKey, keyBuffer);
  } catch {
    return false;
  }
}

// Precomputed valid scrypt dummy hash used to equalize login response timing
// when a username does not exist or has no password set (CWE-208 mitigation).
const DUMMY_SCRYPT_HASH =
  "scrypt$0123456789abcdef0123456789abcdef$" + "0".repeat(128);

export function verifyPasswordConstantTime(
  password: string,
  storedHash?: string | null
): boolean {
  const targetHash = storedHash || DUMMY_SCRYPT_HASH;
  const matched = verifyPassword(password, targetHash);
  return Boolean(storedHash) && matched;
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export async function createGuestUserInDb() {
  // 6 random bytes = 48 bits of entropy (2.8e14 combinations) to prevent collisions
  const suffix = crypto.randomBytes(6).toString("hex");
  const username = `guest_${suffix}`;
  const displayName = `Player #${suffix.slice(0, 6).toUpperCase()}`;

  return prisma.user.create({
    data: {
      username,
      displayName,
      isGuest: true,
    },
    include: {
      _count: { select: { games: true } },
      botProfile: { select: { slug: true } },
    },
  });
}

export async function getCurrentSessionUser(): Promise<SessionUserDTO | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    include: {
      _count: { select: { games: true } },
      botProfile: { select: { slug: true } },
    },
  });

  if (!user) return null;

  // Verify password fingerprint if user has a passwordHash (invalidates old sessions on password change)
  const expectedPwdSig = computePasswordFingerprint(user.passwordHash);
  if (user.passwordHash && payload.pwdSig && payload.pwdSig !== expectedPwdSig) {
    return null;
  }

  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    isGuest: user.isGuest,
    gamesCount: user._count.games,
    hasBotProfile: Boolean(user.botProfile),
    botSlug: user.botProfile?.slug ?? null,
  };
}
