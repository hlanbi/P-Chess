import React from "react";
import type { Metadata } from "next";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Mentions Légales | P-Chess",
  description: "Mentions légales et informations sur l'éditeur de l'application P-Chess.",
};

export default function MentionsLegalesPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-8">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-white">Mentions Légales</h1>
        <p className="mt-1 text-xs text-slate-400">
          Informations légales conformément aux dispositions de la loi pour la confiance dans l&apos;économie numérique (LCEN).
        </p>
      </div>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">1. Éditeur du site</h2>
        <p>
          <strong>Nom / Raison sociale :</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.editorName}</span>
        </p>
        <p>
          <strong>Adresse :</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.editorAddress}</span>
        </p>
        <p>
          <strong>Responsable de la publication :</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.publicationDirector}</span>
        </p>
        <p>
          <strong>Contact :</strong>{" "}
          <a
            href={`mailto:${LEGAL_CONFIG.contactEmail}`}
            className="text-emerald-400 hover:underline"
          >
            {LEGAL_CONFIG.contactEmail}
          </a>
        </p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">2. Hébergement</h2>
        <p>
          <strong>Hébergeur :</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.hostName}</span>
        </p>
        <p>
          <strong>Adresse de l&apos;hébergeur :</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.hostAddress}</span>
        </p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">3. Propriété intellectuelle & Données échiquéennes</h2>
        <p>
          Les coups d&apos;échecs et notations PGN générés lors des parties appartiennent au domaine public sportif. L&apos;algorithme de modélisation comportementale (`CloneBrain`), le code source et l&apos;interface de P-Chess relèvent de la propriété de l&apos;éditeur.
        </p>
      </section>
    </div>
  );
}
