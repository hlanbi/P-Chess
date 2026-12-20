import React from "react";
import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { localizeArchetype, localizeBotName } from "@/lib/i18n";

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
      title: "AI Clone Challenge | P-Chess",
      description:
        "Challenge a behavioral chess AI Clone calibrated from real games on P-Chess.",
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
        title: "AI Clone Not Found or Private | P-Chess",
        description:
          "Build and share your own behavioral chess AI twin on P-Chess.",
      };
    }

    const displayBotName = localizeBotName(bot.botName, "en");
    const displayArchetype = localizeArchetype(bot.archetype, "en");
    const title = `Challenge ${displayBotName} (~${bot.estimatedElo} ELO) | P-Chess`;
    const description = `${displayArchetype} - ${bot.user.displayName}'s behavioral chess clone calibrated from ${bot.gamesAnalyzed} game(s) (${bot.confidence}% fidelity). Play against their style and record your score.`;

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
      title: "AI Clone Challenge | P-Chess",
      description:
        "Challenge a behavioral chess AI Clone calibrated from real games on P-Chess.",
    };
  }
}

export default function PublicBotLayout({ children }: BotLayoutProps) {
  return <>{children}</>;
}
