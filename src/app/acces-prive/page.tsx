import type { Metadata } from "next";
import { PrivateLogin } from "./PrivateLogin";
import { databaseUrl } from "@/server/community/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Arcana Studio — accès privé", robots: { index: false, follow: false } };

/** Page affichée à la place du site en mode privé. */
export default function Page() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4 text-[var(--text)]">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-[var(--border)] bg-[var(--panel)] p-6 shadow-2xl">
        <h1 className="text-lg font-semibold">Arcana Studio</h1>
        <p className="text-xs text-[var(--muted)]">Ce site est pour l&apos;instant privé. Seul son propriétaire peut s&apos;y connecter.</p>
        {databaseUrl() ? <PrivateLogin /> : <p className="text-xs" role="alert">La base de données n&apos;est pas configurée : la connexion est impossible.</p>}
      </div>
    </main>
  );
}
