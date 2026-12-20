import { ImageResponse } from "next/og";
import { prisma } from "@/lib/db";
import { localizeArchetype, localizeBotName } from "@/lib/i18n";
import type { StyleVector } from "@/types/chess";

export const alt = "P-Chess Public AI Clone Challenge Card";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const AXES: Array<{
  key: keyof Pick<
    StyleVector,
    "aggression" | "solidity" | "precision" | "complexity" | "speed"
  >;
  label: string;
}> = [
  { key: "aggression", label: "AGGRESSION" },
  { key: "solidity", label: "SOLIDITY" },
  { key: "precision", label: "PRECISION" },
  { key: "complexity", label: "COMPLEXITY" },
  { key: "speed", label: "SPEED" },
];

export default async function BotOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cleanedSlug = slug?.trim();

  let bot: {
    botName: string;
    ownerDisplayName: string;
    archetype: string;
    estimatedElo: number;
    gamesAnalyzed: number;
    confidence: number;
    styleVector: StyleVector;
    botWins: number;
    challengerWins: number;
    draws: number;
  } | null = null;

  if (cleanedSlug && cleanedSlug.length <= 64) {
    try {
      const record = await prisma.botProfile.findUnique({
        where: { slug: cleanedSlug },
        include: {
          user: { select: { displayName: true } },
          challenges: { select: { result: true } },
        },
      });

      if (record && record.isPublic) {
        const parsedStyle = JSON.parse(record.styleVector) as StyleVector;
        bot = {
          botName: localizeBotName(record.botName, "en"),
          ownerDisplayName: record.user.displayName,
          archetype: localizeArchetype(record.archetype, "en"),
          estimatedElo: record.estimatedElo,
          gamesAnalyzed: record.gamesAnalyzed,
          confidence: record.confidence,
          styleVector: parsedStyle,
          botWins: record.challenges.filter((c) => c.result === "loss").length,
          challengerWins: record.challenges.filter((c) => c.result === "win")
            .length,
          draws: record.challenges.filter((c) => c.result === "draw").length,
        };
      }
    } catch {
      bot = null;
    }
  }

  if (!bot) {
    return new ImageResponse(
      (
        <div
          style={{
            height: "100%",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            backgroundColor: "#07090e",
            color: "#f1f5f9",
            padding: "64px",
            fontFamily: "sans-serif",
            border: "2px solid #1e293b",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "48px",
                height: "48px",
                backgroundColor: "#10b981",
                color: "#07090e",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "24px",
                fontWeight: 900,
                borderRadius: "8px",
              }}
            >
              PC
            </div>
            <span style={{ fontSize: "28px", fontWeight: 800 }}>P-CHESS</span>
          </div>
          <div style={{ display: "flex", fontSize: "54px", fontWeight: 900, color: "#ffffff" }}>
            Chess AI Clone Challenge
          </div>
          <div style={{ display: "flex", fontSize: "22px", color: "#94a3b8" }}>
            Model your 5-axis chess style and share your playable AI twin on pchess-six.vercel.app
          </div>
        </div>
      ),
      { ...size }
    );
  }

  const totalMatches = bot.botWins + bot.challengerWins + bot.draws;

  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#07090e",
          color: "#f1f5f9",
          padding: "56px 64px",
          fontFamily: "sans-serif",
          border: "2px solid #1e293b",
        }}
      >
        {/* Top Brand + ELO Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                backgroundColor: "#10b981",
                color: "#07090e",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "22px",
                fontWeight: 900,
                borderRadius: "8px",
              }}
            >
              PC
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "24px", fontWeight: 800, color: "#ffffff" }}>
                P-CHESS CLONE CHALLENGE
              </span>
              <span style={{ fontSize: "16px", color: "#94a3b8" }}>
                {`Calibrated from ${bot.gamesAnalyzed} real game(s) (${bot.confidence}% fidelity)`}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              backgroundColor: "#111622",
              border: "1px solid #334155",
              borderRadius: "12px",
              padding: "12px 24px",
            }}
          >
            <span style={{ fontSize: "34px", fontWeight: 900, color: "#fbbf24" }}>
              {`~${bot.estimatedElo} ELO`}
            </span>
            <span style={{ fontSize: "13px", color: "#94a3b8", letterSpacing: "0.08em" }}>
              ESTIMATED STRENGTH
            </span>
          </div>
        </div>

        {/* Center Identity */}
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <span
              style={{
                backgroundColor: "#064e3b",
                color: "#6ee7b7",
                fontSize: "18px",
                fontWeight: 700,
                padding: "6px 14px",
                borderRadius: "8px",
              }}
            >
              {bot.archetype}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "54px",
              fontWeight: 900,
              color: "#ffffff",
              lineHeight: 1.08,
            }}
          >
            {`Challenge ${bot.botName}`}
          </div>
        </div>

        {/* 5-Axis StyleVector Bars */}
        <div
          style={{
            display: "flex",
            gap: "16px",
            width: "100%",
          }}
        >
          {AXES.map((axis) => {
            const val = Math.max(
              0,
              Math.min(100, Math.round(bot.styleVector?.[axis.key] ?? 50))
            );
            return (
              <div
                key={axis.key}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  flex: 1,
                  backgroundColor: "#111622",
                  border: "1px solid #1e293b",
                  borderRadius: "10px",
                  padding: "14px 16px",
                  gap: "8px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "13px",
                    color: "#94a3b8",
                    fontWeight: 700,
                  }}
                >
                  <span>{axis.label}</span>
                  <span style={{ color: "#ffffff" }}>{String(val)}</span>
                </div>
                <div
                  style={{
                    width: "100%",
                    height: "8px",
                    backgroundColor: "#1e293b",
                    borderRadius: "999px",
                    display: "flex",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      width: `${val}%`,
                      height: "8px",
                      backgroundColor: "#10b981",
                      borderRadius: "999px",
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Scoreboard & CTA */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #1e293b",
            paddingTop: "20px",
            fontSize: "19px",
          }}
        >
          <div style={{ display: "flex", gap: "24px", color: "#cbd5e1" }}>
            <span>{`Challenges: ${totalMatches}`}</span>
            <span style={{ color: "#34d399" }}>{`Clone Wins: ${bot.botWins}`}</span>
            <span style={{ color: "#fbbf24" }}>{`Draws: ${bot.draws}`}</span>
            <span style={{ color: "#fb7185" }}>{`Challenger Wins: ${bot.challengerWins}`}</span>
          </div>
          <span style={{ color: "#10b981", fontWeight: 800 }}>
            pchess-six.vercel.app
          </span>
        </div>
      </div>
    ),
    { ...size }
  );
}
