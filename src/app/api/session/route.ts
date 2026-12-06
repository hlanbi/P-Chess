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
} from "@/lib/session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { loginActionSchema, updateProfileSchema } from "@/lib/validations";
import type { SessionUserDTO } from "@/types/chess";

export async function GET(req: NextRequest) {
  try {
    const existing = await getCurrentSessionUser();
    if (existing) {
      return NextResponse.json({ user: existing });
    }

    const ip = getClientIp(req);
    const rl = checkRateLimit(`session_get_create:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Trop de créations de sessions rapprochées. Patientez une minute." },
        { status: 429 }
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
    const response = NextResponse.json({ user: dto });
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    console.error("[GET /api/session] Error:", error);
    return NextResponse.json(
      { error: "Impossible d'initialiser la session" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`session_patch:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Trop de requêtes. Réessayez dans quelques secondes." },
        { status: 429 }
      );
    }

    const currentUser = await getCurrentSessionUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: currentUser.id },
      select: { id: true, isGuest: true, passwordHash: true, username: true },
    });
    if (!dbUser) {
      return NextResponse.json({ error: "Utilisateur introuvable" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides" },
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
        return NextResponse.json(
          {
            error:
              "Mot de passe actuel requis ou incorrect pour modifier l'identifiant ou le mot de passe.",
          },
          { status: 403 }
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
          { error: "Cet identifiant est déjà utilisé par un autre joueur." },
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

    const response = NextResponse.json({ user: dto });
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
      { error: "Erreur lors de la mise à jour du profil" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`session_post:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Trop de tentatives. Veuillez patienter une minute." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = loginActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Requête invalide" },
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
      return NextResponse.json(
        { error: "Trop de tentatives sur ce compte. Veuillez patienter une minute." },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
      include: {
        _count: { select: { games: true } },
        botProfile: { select: { slug: true } },
      },
    });

    if (
      !user ||
      !user.passwordHash ||
      !verifyPassword(password, user.passwordHash)
    ) {
      return NextResponse.json(
        { error: "Identifiant ou mot de passe incorrect." },
        { status: 401 }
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
    const response = NextResponse.json({ user: dto });
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    console.error("[POST /api/session] Error:", error);
    return NextResponse.json(
      { error: "Erreur d'authentification" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ loggedOut: true });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
