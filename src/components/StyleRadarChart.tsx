"use client";

import React from "react";
import { useLanguage } from "@/components/LanguageProvider";
import type { StyleVector } from "@/types/chess";

interface StyleRadarChartProps {
  styleVector: StyleVector;
  compareVector?: Partial<StyleVector> | null;
  primaryLabel?: string;
  compareLabel?: string;
  size?: number;
}

const AXES: Array<{
  key: keyof Pick<
    StyleVector,
    "aggression" | "precision" | "solidity" | "complexity" | "speed"
  >;
  en: string;
  fr: string;
}> = [
  { key: "aggression", en: "Aggression", fr: "Agressivité" },
  { key: "precision", en: "Precision", fr: "Précision" },
  { key: "solidity", en: "Solidity", fr: "Solidité" },
  { key: "complexity", en: "Chaos / Risk", fr: "Chaos / Risque" },
  { key: "speed", en: "Tempo", fr: "Cadence" },
];

export function StyleRadarChart({
  styleVector,
  compareVector = null,
  primaryLabel = "AI Clone",
  compareLabel = "Challenger",
  size = 290,
}: StyleRadarChartProps) {
  const { locale } = useLanguage();
  const center = size / 2;
  const radius = size * 0.34;
  const levels = [0.25, 0.5, 0.75, 1.0];

  const getCoordinates = (index: number, normalizedValue: number) => {
    const angle = (Math.PI * 2 * index) / AXES.length - Math.PI / 2;
    const r = radius * Math.max(0.05, Math.min(1, normalizedValue));
    return {
      x: center + r * Math.cos(angle),
      y: center + r * Math.sin(angle),
    };
  };

  const primaryPoints = AXES.map((axis, idx) =>
    getCoordinates(idx, (styleVector[axis.key] ?? 50) / 100)
  );
  const primaryPolygon = primaryPoints.map((p) => `${p.x},${p.y}`).join(" ");

  const comparePoints = compareVector
    ? AXES.map((axis, idx) =>
        getCoordinates(idx, ((compareVector[axis.key] as number) ?? 50) / 100)
      )
    : null;
  const comparePolygon = comparePoints
    ? comparePoints.map((p) => `${p.x},${p.y}`).join(" ")
    : null;

  return (
    <div className="flex flex-col items-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible select-none"
      >
        {/* Concentric Pentagon Rings */}
        {levels.map((lvl) => {
          const pts = AXES.map((_, idx) => getCoordinates(idx, lvl))
            .map((p) => `${p.x},${p.y}`)
            .join(" ");
          return (
            <polygon
              key={lvl}
              points={pts}
              fill="none"
              stroke="#1e293b"
              strokeWidth={lvl === 1 ? 1.5 : 1}
              strokeDasharray={lvl < 1 ? "3 3" : undefined}
            />
          );
        })}

        {/* Axis Spokes */}
        {AXES.map((axis, idx) => {
          const end = getCoordinates(idx, 1);
          return (
            <line
              key={axis.key}
              x1={center}
              y1={center}
              x2={end.x}
              y2={end.y}
              stroke="#1e293b"
              strokeWidth={1}
            />
          );
        })}

        {/* Optional Challenger Comparison Polygon */}
        {comparePolygon && (
          <polygon
            points={comparePolygon}
            fill="rgba(245, 158, 11, 0.20)"
            stroke="#f59e0b"
            strokeWidth={2}
          />
        )}

        {/* Primary Clone Polygon */}
        <polygon
          points={primaryPolygon}
          fill="rgba(16, 185, 129, 0.26)"
          stroke="#10b981"
          strokeWidth={2.5}
        />

        {/* Vertex Dots */}
        {primaryPoints.map((pt, idx) => (
          <circle
            key={AXES[idx].key}
            cx={pt.x}
            cy={pt.y}
            r={4}
            fill="#10b981"
            stroke="#07090e"
            strokeWidth={1.5}
          />
        ))}

        {/* Labels around perimeter */}
        {AXES.map((axis, idx) => {
          const labelPos = getCoordinates(idx, 1.27);
          const val = styleVector[axis.key] ?? 50;
          return (
            <g key={axis.key}>
              <text
                x={labelPos.x}
                y={labelPos.y - 5}
                textAnchor="middle"
                className="fill-slate-300 text-[10px] font-semibold"
              >
                {locale === "fr" ? axis.fr : axis.en}
              </text>
              <text
                x={labelPos.x}
                y={labelPos.y + 8}
                textAnchor="middle"
                className="fill-emerald-400 text-[11px] font-extrabold"
              >
                {val}
              </text>
            </g>
          );
        })}
      </svg>

      {compareVector && (
        <div className="mt-1 flex items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            {primaryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            {compareLabel}
          </span>
        </div>
      )}
    </div>
  );
}
