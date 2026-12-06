import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "P-Chess : Clonage comportemental et style d'échecs";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function Image() {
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
              fontSize: "28px",
              fontWeight: 900,
              borderRadius: "8px",
            }}
          >
            ♞
          </div>
          <span style={{ fontSize: "28px", fontWeight: 800, letterSpacing: "-0.02em" }}>
            P-CHESS
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "880px" }}>
          <div
            style={{
              fontSize: "62px",
              fontWeight: 900,
              lineHeight: 1.08,
              color: "#ffffff",
            }}
          >
            Modélise ton style d&apos;échecs. Partage ton double IA.
          </div>
          <div style={{ fontSize: "26px", color: "#94a3b8", lineHeight: 1.4 }}>
            Arbre d&apos;ouvertures probabiliste, vecteur de style sur 5 axes (agressivité, précision, solidité, risque, cadence) et défis publics.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "24px",
            borderTop: "1px solid #1e293b",
            paddingTop: "24px",
            fontSize: "20px",
            color: "#10b981",
          }}
        >
          <span>1. Ouvertures (OpeningTrie)</span>
          <span>•</span>
          <span>2. Vecteur 5 Axes (Multi-PV)</span>
          <span>•</span>
          <span>3. Défi Public (/bot/slug)</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
