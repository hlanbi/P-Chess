import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  SESSION_COOKIE_NAME,
  createGuestUserInDb,
  getCurrentSessionUser,
  getSessionCookieOptions,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifyPasswordConstantTime,
} from "@/lib/session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  assertSameOrigin,
  logSecurityEvent,
  PRIVATE_NO_STORE_HEADERS,
  rateLimitExceededResponse,
} from "@/lib/security";
import { loginActionSchema, updateProfileSchema } from "@/lib/validations";
import type { SessionUserDTO } from "@/types/chess";

export async function GET(req: NextRequest) {
  try {
    const existing = await getCurrentSessionUser();
    if (existing) {
      return NextResponse.json(
        { user: existing },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const ip = getClientIp(req);
    const rl = checkRateLimit(`session_get_create:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many session requests. Please wait a minute.",
        { route: "GET /api/session", ip }
      );
    }

    const guest = await createGuestUserInDb();
    const dto: SessionUserDTO = {
      id: guest.id,
      username: guest.username,
      displayName: guest.displayName,
      isGuest: guest.isGuest,
      gamesCount: guest._count.games,
      hasBotProfile: false,
      botSlug: null,
    };

    const token = signSessionToken(guest.id, guest.passwordHash);
    const response = NextResponse.json(
      { user: dto },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    console.error("[GET /api/session] Error:", error);
    return NextResponse.json(
      { error: "Unable to initialize session." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const csrfBlocked = assertSameOrigin(req);
    if (csrfBlocked) return csrfBlocked;

    const ip = getClientIp(req);
    const rl = checkRateLimit(`session_patch:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many requests. Please try again shortly.",
        { route: "PATCH /api/session", ip }
      );
    }

    const currentUser = await getCurrentSessionUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: currentUser.id },
      select: { id: true, isGuest: true, passwordHash: true, username: true },
    });
    if (!dbUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }

    const { displayName, username, password, currentPassword } = parsed.data;
    const isChangingUsername = Boolean(username && username !== dbUser.username);
    const isChangingPassword = Boolean(password);

    // Non-guest accounts must verify their current password before changing password or username
    if (
      !dbUser.isGuest &&
      dbUser.passwordHash &&
      (isChangingPassword || isChangingUsername)
    ) {
      if (
        !currentPassword ||
        !verifyPassword(currentPassword, dbUser.passwordHash)
      ) {
        logSecurityEvent("auth_password_change_denied", {
          userId: currentUser.id,
          ip,
        });
        return NextResponse.json(
          {
            error:
              "Current password is required and must be valid to change your username or password.",
          },
          { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }
    }

    const updateData: {
      displayName: string;
      username?: string;
      passwordHash?: string;
      isGuest?: boolean;
    } = {
      displayName,
    };

    if (isChangingUsername && username) {
      const collision = await prisma.user.findUnique({
        where: { username },
        select: { id: true },
      });
      if (collision && collision.id !== currentUser.id) {
        return NextResponse.json(
          { error: "This username is already taken by another player." },
          { status: 409 }
        );
      }
      updateData.username = username;
    }

    if (password) {
      updateData.passwordHash = hashPassword(password);
      updateData.isGuest = false;
    }

    const updated = await prisma.user.update({
      where: { id: currentUser.id },
      data: updateData,
      include: {
        _count: { select: { games: true } },
        botProfile: { select: { slug: true } },
      },
    });

    if (updated.botProfile) {
      await prisma.botProfile.update({
        where: { userId: updated.id },
        data: { botName: `Clone de ${updated.displayName}` },
      });
    }

    const dto: SessionUserDTO = {
      id: updated.id,
      username: updated.username,
      displayName: updated.displayName,
      isGuest: updated.isGuest,
      gamesCount: updated._count.games,
      hasBotProfile: Boolean(updated.botProfile),
      botSlug: updated.botProfile?.slug ?? null,
    };

    const response = NextResponse.json(
      { user: dto },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
    // Refresh session cookie with updated passwordHash fingerprint
    const freshToken = signSessionToken(updated.id, updated.passwordHash);
    response.cookies.set(
      SESSION_COOKIE_NAME,
      freshToken,
      getSessionCookieOptions()
    );
    return response;
  } catch (error) {
    console.error("[PATCH /api/session] Error:", error);
    return NextResponse.json(
      { error: "Failed to update profile." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const csrfBlocked = assertSameOrigin(req);
    if (csrfBlocked) return csrfBlocked;

    const ip = getClientIp(req);
    const rl = checkRateLimit(`session_post:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many login attempts. Please wait a minute.",
        { route: "POST /api/session", ip }
      );
    }

    const body = await req.json();
    const parsed = loginActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request" },
        { status: 400 }
      );
    }

    if (parsed.data.action === "reset_guest") {
      const guest = await createGuestUserInDb();
      const dto: SessionUserDTO = {
        id: guest.id,
        username: guest.username,
        displayName: guest.displayName,
        isGuest: guest.isGuest,
        gamesCount: 0,
        hasBotProfile: false,
        botSlug: null,
      };
      const token = signSessionToken(guest.id, guest.passwordHash);
      const response = NextResponse.json({ user: dto });
      response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
      return response;
    }

    const { username, password } = parsed.data;

    // Rate-limit per target username in addition to IP
    const userRl = checkRateLimit(
      `session_login_user:${username.toLowerCase()}`,
      8,
      60_000
    );
    if (!userRl.allowed) {
      return rateLimitExceededResponse(
        userRl,
        "Too many login attempts for this account. Please wait a minute.",
        { route: "POST /api/session (user)", ip }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
      include: {
        _count: { select: { games: true } },
        botProfile: { select: { slug: true } },
      },
    });

    // Constant-time verification even when user does not exist (mitigates CWE-208 timing enumeration)
    const passwordOk = verifyPasswordConstantTime(password, user?.passwordHash);
    if (!user || !passwordOk) {
      logSecurityEvent("auth_login_failed", {
        ip,
        usernamePrefix: username.slice(0, 3),
      });
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const dto: SessionUserDTO = {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      isGuest: user.isGuest,
      gamesCount: user._count.games,
      hasBotProfile: Boolean(user.botProfile),
      botSlug: user.botProfile?.slug ?? null,
    };

    const token = signSessionToken(user.id, user.passwordHash);
    const response = NextResponse.json(
      { user: dto },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    console.error("[POST /api/session] Error:", error);
    return NextResponse.json(
      { error: "Authentication error." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const csrfBlocked = assertSameOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  const response = NextResponse.json(
    { loggedOut: true },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
