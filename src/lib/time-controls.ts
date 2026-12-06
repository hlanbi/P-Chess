export type TimeControlId =
  | "unlimited"
  | "bullet_1_0"
  | "blitz_3_0"
  | "blitz_3_2"
  | "blitz_5_0"
  | "rapid_10_0";

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  category: string;
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROL_PRESETS: TimeControlPreset[] = [
  {
    id: "blitz_3_2",
    label: "Blitz 3+2",
    category: "Blitz",
    initialMs: 180_000,
    incrementMs: 2_000,
  },
  {
    id: "blitz_5_0",
    label: "Blitz 5+0",
    category: "Blitz",
    initialMs: 300_000,
    incrementMs: 0,
  },
  {
    id: "rapid_10_0",
    label: "Rapide 10+0",
    category: "Rapide",
    initialMs: 600_000,
    incrementMs: 0,
  },
  {
    id: "blitz_3_0",
    label: "Blitz 3+0",
    category: "Blitz",
    initialMs: 180_000,
    incrementMs: 0,
  },
  {
    id: "bullet_1_0",
    label: "Bullet 1+0",
    category: "Bullet",
    initialMs: 60_000,
    incrementMs: 0,
  },
  {
    id: "unlimited",
    label: "Sans pendule",
    category: "Libre",
    initialMs: 0,
    incrementMs: 0,
  },
];

export function getTimeControlPreset(id: TimeControlId): TimeControlPreset {
  return (
    TIME_CONTROL_PRESETS.find((t) => t.id === id) ?? TIME_CONTROL_PRESETS[0]
  );
}

/**
 * Formats a remaining clock time in milliseconds into MM:SS (or 0:SS.d when under 10s).
 */
export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10_000) {
    const wholeSeconds = Math.floor(clamped / 1000);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:0${wholeSeconds}.${tenths}`;
  }
  const totalSeconds = Math.ceil(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0"
  )}`;
}

/**
 * Computes realistic AI/Clone thinking delay (ms) based on its speed score (0-100),
 * move number, and remaining clock time.
 */
export function computeBotDelayMs(
  speedScore: number,
  ply: number,
  remainingMs: number
): number {
  if (remainingMs > 0 && remainingMs < 12_000) {
    // Emergency zeitnot speed-up
    return 180;
  }
  if (ply <= 8) {
    // Fast opening theory execution
    return Math.max(180, Math.round(480 - speedScore * 2.5));
  }
  // Middlegame/endgame cadence scaled by speedScore
  const base = 920 - speedScore * 6.2;
  const jitter = Math.round((Math.random() - 0.5) * 180);
  return Math.max(200, Math.min(1100, Math.round(base + jitter)));
}
