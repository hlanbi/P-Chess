"use client";

import React from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export function LegalNoticeContent() {
  const { tx } = useLanguage();

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-8">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-white">
          {tx("Legal Notice", "Mentions Légales")}
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          {tx(
            "Publisher, hosting, and intellectual property information for P-Chess.",
            "Informations légales conformément aux dispositions de la loi pour la confiance dans l'économie numérique (LCEN)."
          )}
        </p>
      </div>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">
          {tx("1. Publisher", "1. Éditeur du site")}
        </h2>
        <p>
          <strong>{tx("Name / Entity:", "Nom / Raison sociale :")}</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.editorName}</span>
        </p>
        <p>
          <strong>{tx("Address:", "Adresse :")}</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.editorAddress}</span>
        </p>
        <p>
          <strong>
            {tx("Publication Director:", "Responsable de la publication :")}
          </strong>{" "}
          <span className="text-slate-100">
            {LEGAL_CONFIG.publicationDirector}
          </span>
        </p>
        <p>
          <strong>{tx("Contact:", "Contact :")}</strong>{" "}
          <a
            href={`mailto:${LEGAL_CONFIG.contactEmail}`}
            className="text-emerald-400 hover:underline"
          >
            {LEGAL_CONFIG.contactEmail}
          </a>
        </p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">
          {tx("2. Hosting", "2. Hébergement")}
        </h2>
        <p>
          <strong>{tx("Host:", "Hébergeur :")}</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.hostName}</span>
        </p>
        <p>
          <strong>{tx("Host Address:", "Adresse de l'hébergeur :")}</strong>{" "}
          <span className="text-slate-100">{LEGAL_CONFIG.hostAddress}</span>
        </p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">
          {tx(
            "3. Intellectual Property & Chess Data",
            "3. Propriété intellectuelle & Données échiquéennes"
          )}
        </h2>
        <p>
          {tx(
            "Chess moves and PGN notations generated during games are in the public domain. The behavioral modeling engine (CloneBrain), source code, and P-Chess user interface remain the property of the publisher.",
            "Les coups d'échecs et notations PGN générés lors des parties appartiennent au domaine public sportif. L'algorithme de modélisation comportementale (CloneBrain), le code source et l'interface de P-Chess relèvent de la propriété de l'éditeur."
          )}
        </p>
      </section>
    </div>
  );
}

export function PrivacyPolicyContent() {
  const { tx } = useLanguage();

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-8">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-white">
          {tx("Privacy Policy", "Politique de Confidentialité")}
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          {tx(
            "Details of data collected, processing purposes, and your GDPR rights.",
            "Détail des données collectées, de leur finalité et de vos droits (RGPD)."
          )}
        </p>
      </div>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">
          {tx("1. Data Collected", "1. Données collectées")}
        </h2>
        <p>
          {tx(
            "P-Chess follows data minimization principles (Guest-First mode with no required email address):",
            "P-Chess fonctionne selon un principe de minimisation des données (mode « Guest-First » sans email obligatoire) :"
          )}
        </p>
        <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm">
          <li>
            <strong>
              {tx(
                "Technical session cookie (pchess_session):",
                "Cookie de session technique (pchess_session) :"
              )}
            </strong>{" "}
            {tx(
              "HttpOnly cookie signed with HMAC-SHA256 linking your games and AI Clone to your browser session.",
              "Cookie HttpOnly signé par HMAC-SHA256 permettant de rattacher vos parties et votre Clone IA à votre session navigateur."
            )}
          </li>
          <li>
            <strong>
              {tx(
                "Game Data (PGN & Telemetry):",
                "Données de jeu (PGN & Télémétrie) :"
              )}
            </strong>{" "}
            {tx(
              "Played moves, per-move thinking pace, openings, and evaluation statistics needed to compute your StyleVector.",
              "Coups joués, cadence par coup, ouvertures et statistiques d'évaluation nécessaires au calcul de votre StyleVector."
            )}
          </li>
          <li>
            <strong>
              {tx(
                "Optional Username & Password:",
                "Identifiant & Mot de passe optionnel :"
              )}
            </strong>{" "}
            {tx(
              "If you choose to secure your guest profile, your password is salted and hashed using scrypt.",
              "Si vous choisissez de verrouiller votre profil invité, votre mot de passe est haché avec sel aléatoire via scrypt."
            )}
          </li>
        </ul>
      </section>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">
          {tx(
            "2. Public AI Clone Sharing",
            "2. Partage public du Clone IA"
          )}
        </h2>
        <p>
          {tx(
            "When you generate an AI Clone, a unique URL (/bot/[slug]) is created so friends can play your twin. Only your chosen display name, statistical chess profile, and challenge history for that bot are visible.",
            "Lorsque vous générez un Clone IA, une URL unique (/bot/[slug]) est créée afin que vos amis puissent affronter votre double. Seuls le nom d'affichage choisi, le profil statistique échiquéen et l'historique des défis sur ce bot y sont visibles."
          )}
        </p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-3 text-sm text-slate-300">
        <h2 className="text-base font-bold text-white">
          {tx("3. Your Rights & GDPR Contact", "3. Vos droits & Contact RGPD")}
        </h2>
        <p>
          {tx(
            "You can delete your saved games directly from the Games & Import page. For any complete profile deletion request:",
            "Vous pouvez supprimer vos parties enregistrées directement depuis la page Parties & Import. Pour toute demande d'effacement complet de profil :"
          )}
        </p>
        <p>
          <strong>
            {tx(
              "Data Controller / DPO Contact:",
              "Responsable du traitement / Contact DPO :"
            )}
          </strong>{" "}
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
