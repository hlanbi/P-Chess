import React from "react";
import type { Metadata } from "next";
import { prisma } from "@/lib/db";

interface BotLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const cleanedSlug = slug?.trim();

  if (!cleanedSlug || cleanedSlug.length > 64) {
    return {
      title: "Défi Clone IA | P-Chess",
      description:
        "Affronte un Clone comportemental d'échecs calibré sur de vraies parties sur P-Chess.",
    };
  }

  try {
    const bot = await prisma.botProfile.findUnique({
      where: { slug: cleanedSlug },
      select: {
        botName: true,
        archetype: true,
        estimatedElo: true,
        gamesAnalyzed: true,
        confidence: true,
        isPublic: true,
        user: { select: { displayName: true } },
      },
    });

    if (!bot || !bot.isPublic) {
      return {
        title: "Clone IA introuvable ou privé | P-Chess",
        description:
          "Crée et partage ton propre double IA d'échecs sur P-Chess.",
      };
    }

    const title = `Défie ${bot.botName} (~${bot.estimatedElo} ELO) | P-Chess`;
    const description = `${bot.archetype} - Clone comportemental de ${bot.user.displayName} calibré sur ${bot.gamesAnalyzed} partie(s) (fidélité ${bot.confidence}%). Joue contre son style et inscris ton score.`;

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
      },
    };
  } catch {
    return {
      title: "Défi Clone IA | P-Chess",
      description:
        "Affronte un Clone comportemental d'échecs calibré sur de vraies parties sur P-Chess.",
    };
  }
}

export default function PublicBotLayout({ children }: BotLayoutProps) {
  return <>{children}</>;
}
