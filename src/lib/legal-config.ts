export const LEGAL_CONFIG = {
  editorName:
    process.env.NEXT_PUBLIC_LEGAL_EDITOR ||
    "P-Chess (Independent software project, non-commercial use)",
  editorAddress:
    process.env.NEXT_PUBLIC_LEGAL_ADDRESS ||
    "France (full contact details available on request via email)",
  publicationDirector:
    process.env.NEXT_PUBLIC_LEGAL_DIRECTOR || "P-Chess Team",
  contactEmail:
    process.env.NEXT_PUBLIC_LEGAL_EMAIL || "contact@p-chess.app",
  dpoEmail:
    process.env.NEXT_PUBLIC_LEGAL_DPO_EMAIL ||
    process.env.NEXT_PUBLIC_LEGAL_EMAIL ||
    "privacy@p-chess.app",
  hostName: process.env.NEXT_PUBLIC_LEGAL_HOST_NAME || "Vercel Inc.",
  hostAddress:
    process.env.NEXT_PUBLIC_LEGAL_HOST_ADDRESS ||
    "440 N Barranca Ave #4133, Covina, CA 91723, United States",
};
