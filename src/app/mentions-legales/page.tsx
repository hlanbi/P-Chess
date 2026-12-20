import React from "react";
import type { Metadata } from "next";
import { LegalNoticeContent } from "@/components/LegalPagesContent";

export const metadata: Metadata = {
  title: "Legal Notice | P-Chess",
  description: "Legal notice and publisher information for the P-Chess application.",
};

export default function MentionsLegalesPage() {
  return <LegalNoticeContent />;
}
