import React from "react";
import type { Metadata } from "next";
import { PrivacyPolicyContent } from "@/components/LegalPagesContent";

export const metadata: Metadata = {
  title: "Privacy Policy | P-Chess",
  description: "Privacy policy and personal data protection on P-Chess.",
};

export default function ConfidentialitePage() {
  return <PrivacyPolicyContent />;
}
