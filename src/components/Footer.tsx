"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";

export function Footer() {
  const { tx } = useLanguage();

  return (
    <footer className="border-t border-slate-800 bg-arena-950 py-6 text-xs text-slate-400">
      <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <Image
            src="/logo.png"
            alt="P-Chess logo"
            width={20}
            height={20}
            className="h-5 w-5 rounded border border-slate-800 object-cover"
          />
          <span className="font-bold text-slate-200">P-CHESS</span>
          <span>•</span>
          <span>
            {tx(
              "Behavioral chess style cloning lab",
              "Laboratoire de clonage comportemental d'échecs"
            )}
          </span>
        </div>

        <nav className="flex flex-wrap items-center gap-4">
          <Link href="/play" className="hover:text-white transition-colors">
            {tx("AI Arena", "Arène IA")}
          </Link>
          <Link href="/games" className="hover:text-white transition-colors">
            {tx("Games & Import", "Parties & Import")}
          </Link>
          <Link href="/clone" className="hover:text-white transition-colors">
            {tx("My Clone", "Mon Clone")}
          </Link>
          <Link href="/clones" className="hover:text-white transition-colors">
            {tx("Public Clones", "Clones Publics")}
          </Link>
          <Link
            href="/mentions-legales"
            className="hover:text-white transition-colors"
          >
            {tx("Legal Notice", "Mentions légales")}
          </Link>
          <Link
            href="/confidentialite"
            className="hover:text-white transition-colors"
          >
            {tx("Privacy", "Confidentialité")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
