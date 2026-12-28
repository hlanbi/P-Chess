"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/components/SessionProvider";
import { useLanguage } from "@/components/LanguageProvider";

export function Navbar() {
  const pathname = usePathname();
  const { user, loading, setUser, refreshSession } = useSession();
  const { locale, setLocale, tx } = useLanguage();
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"profile" | "login">("profile");

  // Profile form state
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");

  // Login form state
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const openModal = () => {
    if (user) {
      setDisplayName(user.displayName);
      setUsername(user.username);
      setPassword("");
      setCurrentPassword("");
    }
    setStatusMsg(null);
    setModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);

    try {
      const payload: Record<string, string> = {
        displayName: displayName.trim(),
      };
      if (username.trim()) payload.username = username.trim();
      if (password.trim()) payload.password = password;
      if (currentPassword.trim()) payload.currentPassword = currentPassword;

      const res = await fetch("/api/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({
          type: "error",
          text: data.error || tx("Failed to save profile", "Erreur lors de la sauvegarde"),
        });
      } else {
        setUser(data.user);
        setPassword("");
        setCurrentPassword("");
        setStatusMsg({
          type: "success",
          text: data.user.isGuest
            ? tx("Profile updated.", "Profil mis à jour.")
            : tx("Account secured and updated.", "Compte sécurisé et mis à jour."),
        });
      }
    } catch {
      setStatusMsg({ type: "error", text: tx("Network error.", "Erreur réseau.") });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);

    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({
          type: "error",
          text: data.error || tx("Login failed", "Échec de connexion"),
        });
      } else {
        setUser(data.user);
        setLoginPassword("");
        setModalOpen(false);
        await refreshSession();
      }
    } catch {
      setStatusMsg({ type: "error", text: tx("Network error.", "Erreur réseau.") });
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewGuest = async () => {
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_guest" }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setUser(data.user);
        setModalOpen(false);
        await refreshSession();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    setStatusMsg(null);
    try {
      await fetch("/api/session", { method: "DELETE" });
      setModalOpen(false);
      await refreshSession();
    } finally {
      setSubmitting(false);
    }
  };

  const navItems = [
    { href: "/", label: tx("HQ & Progress", "QG & Progression") },
    { href: "/play", label: tx("AI Arena", "Arène IA") },
    { href: "/games", label: tx("Games & Import", "Parties & Import") },
    { href: "/clone", label: tx("My AI Clone", "Mon Clone IA") },
    { href: "/clones", label: tx("Public Clones", "Clones Publics") },
  ];

  const isNavActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-arena-950">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <Image
                src="/logo.png"
                alt="P-Chess logo"
                width={36}
                height={36}
                priority
                className="h-9 w-9 rounded-lg border border-slate-700/80 object-cover"
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold tracking-tight text-white">
                    P-CHESS
                  </span>
                  <span className="rounded border border-slate-700 bg-arena-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                    CLONE LAB
                  </span>
                </div>
                <p className="text-xs text-slate-400 hidden sm:block">
                  {tx("Behavioral chess cloning", "Clonage comportemental d'échecs")}
                </p>
              </div>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-arena-800 text-emerald-300 border border-slate-700"
                        : "text-slate-400 hover:bg-arena-900 hover:text-slate-200"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Language Toggle (EN / FR) */}
            <div
              className="flex items-center rounded-lg border border-slate-800 bg-arena-900 p-0.5 font-mono text-[11px] font-bold"
              role="group"
              aria-label="Language switcher"
            >
              <button
                type="button"
                onClick={() => setLocale("en")}
                className={`rounded-md px-2 py-1 transition-colors ${
                  locale === "en"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale("fr")}
                className={`rounded-md px-2 py-1 transition-colors ${
                  locale === "fr"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                FR
              </button>
            </div>

            {loading ? (
              <div className="h-9 w-36 animate-pulse rounded-lg bg-slate-800" />
            ) : user ? (
              <button
                onClick={openModal}
                className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-arena-900 px-3 py-1.5 text-left transition-colors hover:border-slate-700 hover:bg-arena-800"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-arena-950 font-mono text-xs font-bold text-emerald-400">
                  {user.displayName.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-100">
                      {user.displayName}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        user.isGuest
                          ? "bg-amber-500/10 text-amber-400"
                          : "bg-emerald-500/10 text-emerald-400"
                      }`}
                    >
                      {user.isGuest
                        ? tx("Guest", "Invité")
                        : tx("Verified", "Vérifié")}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-slate-400">
                    {user.gamesCount}{" "}
                    {tx(
                      user.gamesCount === 1 ? "game" : "games",
                      user.gamesCount > 1 ? "parties" : "partie"
                    )}
                  </p>
                </div>
              </button>
            ) : null}
          </div>
        </div>

        {/* Mobile bottom sub-nav */}
        <div className="flex md:hidden border-t border-slate-800 bg-arena-950 px-2 py-1.5 justify-around overflow-x-auto gap-1">
          {navItems.map((item) => {
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  active
                    ? "bg-arena-800 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </header>

      {/* Account / Guest Management Modal */}
      {modalOpen && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-arena-900 p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h2 className="text-base font-bold text-white">
                {tx("Profile & Session Management", "Gestion du Profil & Session")}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                {tx("Close", "Fermer")}
              </button>
            </div>

            <div className="mt-4 flex rounded-lg bg-arena-950 p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("profile");
                  setStatusMsg(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === "profile"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {tx(
                  `My Profile (${user.isGuest ? "Guest" : "Secured"})`,
                  `Mon Profil (${user.isGuest ? "Invité" : "Sécurisé"})`
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("login");
                  setStatusMsg(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === "login"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {tx("Sign In / Switch", "Connexion / Autre profil")}
              </button>
            </div>

            {statusMsg && (
              <div
                className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                  statusMsg.type === "success"
                    ? "border-slate-700 bg-emerald-500/10 text-emerald-300"
                    : "border-rose-500/40 bg-rose-500/10 text-rose-300"
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            {activeTab === "profile" ? (
              <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {tx(
                      "Display Name (shown on your AI Clone)",
                      "Nom du joueur (affiché sur ton Clone IA)"
                    )}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={32}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-arena-950 px-3.5 py-2 text-sm text-white focus:border-emerald-600 focus:outline-none"
                    placeholder={tx("e.g., Magnus, Alex...", "Ex: Magnus, Maxime...")}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {tx("Unique Username", "Identifiant unique (Username)")}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-arena-950 px-3.5 py-2 text-sm text-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="rounded-lg border border-slate-800 bg-arena-950 p-3.5">
                  <div className="text-xs font-semibold text-amber-300 mb-1">
                    {user.isGuest
                      ? tx(
                          "Lock this guest account (Optional)",
                          "Verrouiller ce compte invité (Optionnel)"
                        )
                      : tx(
                          "Change password (Optional)",
                          "Modifier le mot de passe (Optionnel)"
                        )}
                  </div>
                  <p className="text-[11px] text-slate-400 mb-2.5">
                    {user.isGuest
                      ? tx(
                          "Add a password to access your clone from another device.",
                          "Ajoute un mot de passe pour retrouver ton clone sur un autre appareil."
                        )
                      : tx(
                          "Leave blank to keep your current password.",
                          "Laisse vide pour conserver ton mot de passe actuel."
                        )}
                  </p>
                  {!user.isGuest && (
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder={tx(
                        "Current password (if changing)",
                        "Mot de passe actuel (si modification)"
                      )}
                      className="mb-2 w-full rounded-lg border border-slate-700 bg-arena-900 px-3.5 py-2 text-sm text-white focus:border-emerald-600 focus:outline-none"
                    />
                  )}
                  <input
                    type="password"
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tx(
                      "New password (8+ characters)",
                      "Nouveau mot de passe (8+ caractères)"
                    )}
                    className="w-full rounded-lg border border-slate-700 bg-arena-900 px-3.5 py-2 text-sm text-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
                  {!user.isGuest ? (
                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={submitting}
                      className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      {tx("Sign out", "Se déconnecter")}
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="rounded-md border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                    >
                      {tx("Cancel", "Annuler")}
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-md bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {submitting
                        ? tx("Saving...", "Enregistrement...")
                        : tx("Save", "Sauvegarder")}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="mt-4 space-y-4">
                <form onSubmit={handleLogin} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {tx("Username", "Identifiant (Username)")}
                    </label>
                    <input
                      type="text"
                      required
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      placeholder="e.g. alex_chess"
                      className="w-full rounded-lg border border-slate-700 bg-arena-950 px-3.5 py-2 text-sm text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {tx("Password", "Mot de passe")}
                    </label>
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-700 bg-arena-950 px-3.5 py-2 text-sm text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-md bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {submitting
                      ? tx("Signing in...", "Connexion...")
                      : tx("Sign in to this profile", "Se connecter à ce profil")}
                  </button>
                </form>

                <div className="border-t border-slate-800 pt-3">
                  <button
                    type="button"
                    onClick={handleNewGuest}
                    disabled={submitting}
                    className="w-full rounded-md border border-slate-700 bg-arena-950 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                  >
                    {tx(
                      "Start a fresh Guest session",
                      "Créer une nouvelle session Invité vierge"
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
