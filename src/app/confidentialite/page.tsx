import React from "react";
import type { Metadata } from "next";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Politique de Confidentialité | P-Chess",
  description: "Politique de confidentialité et gestion des données personnelles sur P-Chess.",
};

export default function ConfidentialitePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-8">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-white">Politique de Confidentialité</h1>
        <p className="mt-1 text-xs text-slate-400">
          Détail des données collectées, de leur finalité et de vos droits (RGPD).
        </p>
      </div>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">1. Données collectées</h2>
        <p>
          P-Chess fonctionne selon un principe de minimisation des données (mode « Guest-First » sans email obligatoire) :
        </p>
        <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm">
          <li>
            <strong>Cookie de session technique (`pchess_session`) :</strong> Cookie `HttpOnly` signé par `HMAC-SHA256` permettant de rattacher vos parties et votre Clone IA à votre session navigateur.
          </li>
          <li>
            <strong>Données de jeu (PGN & Télémétrie) :</strong> Coups joués, cadence par coup, ouvertures et statistiques d&apos;évaluation nécessaires au calcul de votre `StyleVector`.
          </li>
          <li>
            <strong>Identifiant & Mot de passe optionnel :</strong> Si vous choisissez de verrouiller votre profil invité, votre mot de passe est haché avec sel aléatoire via `scrypt`.
          </li>
        </ul>
      </section>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">2. Partage public du Clone IA</h2>
        <p>
          Lorsque vous générez un Clone IA, une URL unique (`/bot/[slug]`) est créée afin que vos amis puissent affronter votre double. Seuls le nom d&apos;affichage choisi, le profil statistique échiquéen et l&apos;historique des défis sur ce bot y sont visibles.
        </p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">3. Vos droits & Contact RGPD</h2>
        <p>
          Vous pouvez supprimer vos parties enregistrées directement depuis la page <strong>Parties &amp; Import</strong>. Pour toute demande d&apos;effacement complet de profil :
        </p>
        <p>
          <strong>Responsable du traitement / Contact DPO :</strong>{" "}
          <a
            href={`mailto:${LEGAL_CONFIG.dpoEmail}`}
            className="text-emerald-400 hover:underline"
          >
            {LEGAL_CONFIG.dpoEmail}
          </a>
        </p>
      </section>
    </div>
  );
}
