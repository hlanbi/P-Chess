import React from "react";
import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-slate-800 bg-arena-950 py-6 text-xs text-slate-400">
      <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-200">P-CHESS</span>
          <span>•</span>
          <span>Laboratoire de clonage comportemental d&apos;échecs</span>
        </div>

        <nav className="flex flex-wrap items-center gap-4">
          <Link href="/play" className="hover:text-white transition-colors">
            Arène IA
          </Link>
          <Link href="/games" className="hover:text-white transition-colors">
            Parties &amp; Import
          </Link>
          <Link href="/clone" className="hover:text-white transition-colors">
            Mon Clone
          </Link>
          <Link
            href="/mentions-legales"
            className="hover:text-white transition-colors"
          >
            Mentions légales
          </Link>
          <Link
            href="/confidentialite"
            className="hover:text-white transition-colors"
          >
            Confidentialité
          </Link>
        </nav>
      </div>
    </footer>
  );
}
