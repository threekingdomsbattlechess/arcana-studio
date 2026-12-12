"use client";
import { useCallback, useEffect, useState } from "react";
import { Flag, RefreshCw, Search, ShieldCheck, ThumbsDown, ThumbsUp } from "lucide-react";
import { Dialog } from "../ui/Dialog";
import { Button, cx } from "../ui/primitives";
import { api, previewUrl } from "@/lib/community/client";
import { COLOR_FAMILIES } from "@/lib/community/rules";
import { REPORT_REASONS, STATUS_LABELS, type FrameListResponse, type FrameSummary, type ReportItem } from "@/lib/community/types";
import { STYLES } from "@/lib/templates/styles";
import * as lib from "@/lib/library/store";
import type { LibraryItem } from "@/lib/library/types";
import { openProfile, requireLogin, useCommunity, type CommunityTab } from "@/store/community";
import { adoptCommunityFrame, proposeLibraryItem, wizardWithCommunityFrame } from "@/store/community-actions";
import { Avatar, ErrorText, Spinner, VoteBar, fieldCls, fmtDate } from "./parts";

const TABS: { id: CommunityTab; label: string }[] = [
  { id: "validated", label: "Cadres validés" },
  { id: "vote", label: "Cadres à voter" },
  { id: "mine", label: "Mes cadres" },
  { id: "review", label: "Modération" },
];

const styleName = (id: string) => STYLES.find((s) => s.id === id)?.name ?? (id === "autre" ? "Autre" : id);

/** CADRES DE LA COMMUNAUTÉ : galerie publique, votes, mes cadres, modération. */
export function CommunityDialog({ onClose }: { onClose: () => void }) {
  const tab = useCommunity((s) => s.tab);
  const me = useCommunity((s) => s.me);
  const status = useCommunity((s) => s.status);
  const set = useCommunity((s) => s.set);
  const isMod = me?.role === "moderator" || me?.role === "admin";
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"recent" | "popular" | "used">("recent");
  const [style, setStyle] = useState("");
  const [color, setColor] = useState("");
  const [creator, setCreator] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<FrameListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<FrameSummary | null>(null);

  const needsLogin = (tab === "mine" || tab === "review") && !me;
  const load = useCallback(
    async (silent = false) => {
      if (!status?.configured || needsLogin) return;
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({ section: tab, sort, page: String(page) });
        if (q.trim()) params.set("q", q.trim());
        if (style) params.set("style", style);
        if (color) params.set("color", color);
        if (creator.trim()) params.set("creator", creator.trim());
        const r = await api<FrameListResponse>(`/api/frames?${params}`);
        setData(r);
        setError(null);
        setDetail((d) => (d ? (r.frames.find((f) => f.id === d.id) ?? d) : d));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [status?.configured, needsLogin, tab, sort, page, q, style, color, creator],
  );

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  // Compteurs actualisés sans recharger la page (interrogation périodique du serveur)
  useEffect(() => {
    if (tab !== "vote" && tab !== "review") return;
    const id = setInterval(() => document.visibilityState === "visible" && void load(true), 15_000);
    return () => clearInterval(id);
  }, [tab, load]);

  const replace = (f: FrameSummary) => {
    setData((d) => (d ? { ...d, frames: d.frames.map((x) => (x.id === f.id ? f : x)) } : d));
    setDetail((d) => (d?.id === f.id ? f : d));
  };

  return (
    <Dialog title="Cadres de la communauté" onClose={onClose} width={1180}>
      {!status?.configured ? (
        <p className="rounded-md bg-amber-500/15 px-3 py-2 text-xs text-amber-300" data-testid="community-unconfigured">
          La communauté n&apos;est pas configurée sur ce serveur (base de données PostgreSQL absente : variable DATABASE_URL). L&apos;éditeur, la bibliothèque personnelle et l&apos;IA restent utilisables. Voir le README, section « Configurer la communauté ».
        </p>
      ) : (
        <div className="flex min-h-[60vh] flex-col gap-3" data-testid="community-dialog">
          <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border)] pb-2" role="tablist">
            {TABS.filter((t) => t.id !== "review" || isMod).map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} data-testid={`community-tab-${t.id}`}
                onClick={() => { set({ tab: t.id }); setPage(1); setDetail(null); }}
                className={cx("rounded-md px-3 py-1.5 text-xs", tab === t.id ? "bg-[var(--accent)] font-semibold text-[var(--accent-contrast)]" : "hover:bg-[var(--panel-3)]")}>
                {t.label}
              </button>
            ))}
            <span className="flex-1" />
            <span className="text-[11px] text-[var(--muted)]">
              Seuil : 20 votes positifs de comptes différents{status.moderation === "manual" ? ", puis validation par la modération" : ", puis contrôles automatiques"}.
            </span>
            <Button size="sm" variant="ghost" onClick={() => void load()} aria-label="Actualiser"><RefreshCw size={13} /></Button>
          </div>

          {tab !== "mine" && tab !== "review" && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="relative min-w-52 flex-1 text-[11px]">
                <Search size={13} className="pointer-events-none absolute top-[25px] left-2 text-[var(--muted)]" />
                Recherche
                <input className={cx(fieldCls, "pl-7")} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Nom, titre, créateur, étiquette…" data-testid="community-search" />
              </label>
              <label className="text-[11px]">Tri
                <select className={fieldCls} value={sort} onChange={(e) => { setSort(e.target.value as typeof sort); setPage(1); }} data-testid="community-sort">
                  <option value="recent">Plus récents</option>
                  <option value="popular">Plus populaires</option>
                  {tab === "validated" && <option value="used">Plus utilisés</option>}
                </select>
              </label>
              <label className="text-[11px]">Style
                <select className={fieldCls} value={style} onChange={(e) => { setStyle(e.target.value); setPage(1); }} data-testid="community-style">
                  <option value="">Tous</option>
                  {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  <option value="autre">Autre</option>
                </select>
              </label>
              <label className="text-[11px]">Couleur
                <select className={fieldCls} value={color} onChange={(e) => { setColor(e.target.value); setPage(1); }} data-testid="community-color">
                  <option value="">Toutes</option>
                  {COLOR_FAMILIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="w-36 text-[11px]">Créateur
                <input className={fieldCls} value={creator} onChange={(e) => { setCreator(e.target.value); setPage(1); }} data-testid="community-creator" />
              </label>
            </div>
          )}

          <ErrorText error={error} />
          {needsLogin ? (
            <div className="rounded-md border border-[var(--border)] p-4 text-xs">
              Connectez-vous pour voir vos cadres.{" "}
              <Button size="sm" variant="primary" onClick={() => requireLogin(() => set({ open: "community" }))} data-testid="community-login">Se connecter</Button>
            </div>
          ) : (
            <>
              {tab === "mine" && <LocalFrames />}
              {tab === "review" && <ReportsPanel onChanged={() => void load(true)} />}
              {tab === "mine" && <h3 className="text-xs font-semibold">Mes propositions envoyées</h3>}
              {loading && !data ? <Spinner label="Chargement…" /> : null}
              {data && (
                <>
                  {data.frames.length === 0 && <p className="text-xs text-[var(--muted)]" data-testid="community-empty">Aucun cadre ici pour le moment.</p>}
                  <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" data-testid="community-grid">
                    {data.frames.map((f) => <FrameTile key={f.id} frame={f} tab={tab} onChange={replace} onOpen={() => setDetail(f)} />)}
                  </ul>
                  {data.total > data.pageSize && (
                    <div className="flex items-center justify-center gap-2 text-xs">
                      <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</Button>
                      Page {page} / {Math.ceil(data.total / data.pageSize)}
                      <Button size="sm" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Suivant</Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {detail && <FrameDetail frame={detail} onClose={() => setDetail(null)} onChange={(f) => { replace(f); void load(true); }} />}
        </div>
      )}
    </Dialog>
  );
}

function FrameTile({ frame: f, tab, onChange, onOpen }: { frame: FrameSummary; tab: CommunityTab; onChange: (f: FrameSummary) => void; onOpen: () => void }) {
  const me = useCommunity((s) => s.me);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const own = me?.id === f.creator.id;
  const votable = f.status === "pending" || f.status === "in_review";

  const doVote = async (value: 1 | -1) => {
    if (!requireLogin(() => undefined)) return;
    setBusy(true);
    setError(null);
    try {
      const { frame } = await api<{ frame: FrameSummary }>(`/api/frames/${f.id}/vote`, { body: { value: f.myVote === value ? 0 : value } });
      onChange(frame);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--panel-2)]" data-testid="community-frame" data-frame-id={f.id} data-status={f.status} data-public-name={f.publicName ?? ""}>
      <button type="button" className="checker flex h-44 items-center justify-center p-2" onClick={onOpen} aria-label={`Aperçu détaillé de ${f.publicName ?? f.title}`} data-testid="frame-open">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={previewUrl(f.id)} alt="" className="max-h-40 max-w-full object-contain" loading="lazy" />
      </button>
      <div className="flex flex-1 flex-col gap-1 p-2 text-xs">
        <div className="truncate font-semibold" title={f.publicName ?? f.title} data-testid="frame-name">{f.publicName ?? f.title}</div>
        <button type="button" className="flex items-center gap-1 text-[11px] text-[var(--muted)] hover:underline" onClick={() => openProfile(f.creator.username)}>
          <Avatar userId={f.creator.id} has={f.creator.hasAvatar} size={16} /> Cadre proposé par {f.creator.username}
        </button>
        {f.origin && <div className="truncate text-[10px] text-[var(--muted)]">Variante de « {f.origin.publicName ?? f.origin.title} » par {f.origin.creatorUsername}</div>}
        <div className="text-[10px] text-[var(--muted)]">
          {f.status === "validated" ? `Validé le ${fmtDate(f.validatedAt)} · 👍 ${f.positiveAtValidation ?? f.positive} · ${f.useCount} utilisation(s)` : `Proposé le ${fmtDate(f.submittedAt)} · ${styleName(f.style)}`}
        </div>
        {f.status === "validated" && (
          <div className="flex items-center gap-1 text-[10px] text-[var(--muted)]">
            {styleName(f.style)}
            {f.dominantColors.map((c) => <span key={c} title={c} className="inline-block h-3 w-3 rounded-sm border border-[var(--border)]" style={{ background: c }} />)}
          </div>
        )}
        {(tab === "mine" || tab === "review") && (
          <span className={cx("w-fit rounded px-1.5 py-0.5 text-[10px]", f.status === "validated" ? "bg-emerald-500/20 text-emerald-300" : f.status === "rejected" || f.status === "removed" ? "bg-red-500/20 text-red-300" : "bg-[var(--panel-3)]")} data-testid="frame-status">
            {STATUS_LABELS[f.status]}
          </span>
        )}
        {f.moderationNote && (tab === "mine" || tab === "review") && <p className="text-[10px] text-[var(--muted)]">Note de modération : {f.moderationNote}</p>}
        {votable && <VoteBar positive={f.positive} />}
        {votable && (
          <div className="flex items-center gap-1">
            <Button size="sm" variant={f.myVote === 1 ? "primary" : "default"} disabled={busy || own} aria-pressed={f.myVote === 1} title={own ? "Vous ne pouvez pas voter pour votre propre cadre" : f.myVote === 1 ? "Retirer mon vote positif" : "Vote positif"} onClick={() => void doVote(1)} data-testid="vote-up">
              <ThumbsUp size={13} /> <span data-testid="count-up">{f.positive}</span>
            </Button>
            <Button size="sm" variant={f.myVote === -1 ? "primary" : "default"} disabled={busy || own} aria-pressed={f.myVote === -1} title={own ? "Vous ne pouvez pas voter pour votre propre cadre" : f.myVote === -1 ? "Retirer mon vote négatif" : "Vote négatif"} onClick={() => void doVote(-1)} data-testid="vote-down">
              <ThumbsDown size={13} /> <span data-testid="count-down">{f.negative}</span>
            </Button>
            {own && <span className="text-[10px] text-[var(--muted)]">Votre cadre</span>}
          </div>
        )}
        {f.status === "validated" && tab !== "review" && (
          <div className="mt-auto flex flex-wrap gap-1 pt-1">
            <Button size="sm" variant="primary" onClick={() => void adoptCommunityFrame(f, "card")} data-testid="frame-use">Utiliser ce cadre</Button>
            <Button size="sm" onClick={() => void wizardWithCommunityFrame(f)} title="Créateur de carte en 5 étapes avec ce cadre" data-testid="frame-wizard">Créer pas à pas</Button>
            <Button size="sm" onClick={() => void adoptCommunityFrame(f, "variant")} title="Ouvre une copie dans l'éditeur de cadres : votre variante aura ses propres votes" data-testid="frame-variant">Créer une variante</Button>
          </div>
        )}
        {tab === "mine" && votable && (
          <Button size="sm" variant="ghost" className="mt-auto w-fit" onClick={async () => {
            try {
              onChange((await api<{ frame: FrameSummary }>(`/api/frames/${f.id}/withdraw`, { body: {} })).frame);
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            }
          }} data-testid="frame-withdraw">Retirer ma proposition</Button>
        )}
        <ErrorText error={error} testId="frame-error" />
      </div>
    </li>
  );
}

function FrameDetail({ frame: f, onClose, onChange }: { frame: FrameSummary; onClose: () => void; onChange: (f: FrameSummary) => void }) {
  const me = useCommunity((s) => s.me);
  const isMod = me?.role === "moderator" || me?.role === "admin";
  const [reason, setReason] = useState<keyof typeof REPORT_REASONS>("droits");
  const [details, setDetails] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const report = async () => {
    if (!requireLogin(() => undefined)) return;
    setError(null);
    try {
      await api(`/api/frames/${f.id}/report`, { body: { reason, details } });
      setMsg("Signalement envoyé à la modération. Merci.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const moderate = async (action: "approve" | "reject" | "remove") => {
    setError(null);
    try {
      const { frame } = await api<{ frame: FrameSummary }>(`/api/frames/${f.id}/moderate`, { body: { action, note } });
      onChange(frame);
      setMsg(action === "approve" ? `Cadre validé sous le nom « ${frame.publicName} ».` : action === "reject" ? "Proposition refusée." : "Cadre retiré de la publication.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="fixed inset-y-0 right-0 z-[60] flex w-full max-w-md flex-col gap-3 overflow-y-auto border-l border-[var(--border)] bg-[var(--panel)] p-4 shadow-2xl" aria-label="Aperçu détaillé" data-testid="frame-detail">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{f.publicName ?? f.title}</h3>
        <Button size="sm" variant="ghost" onClick={onClose} data-testid="frame-detail-close">Fermer</Button>
      </div>
      <div className="checker flex items-center justify-center rounded-md p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={previewUrl(f.id)} alt={`Aperçu du cadre ${f.publicName ?? f.title}`} className="max-h-[50vh] object-contain" />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-[var(--muted)]">Titre</dt><dd>{f.title}</dd>
        {f.publicName && (<><dt className="text-[var(--muted)]">Nom définitif</dt><dd>{f.publicName}</dd></>)}
        <dt className="text-[var(--muted)]">Créateur</dt><dd>{f.creator.username}{f.creatorNameAtSubmission !== f.creator.username && ` (proposé sous le nom ${f.creatorNameAtSubmission})`}</dd>
        {f.origin && (<><dt className="text-[var(--muted)]">Créateur d&apos;origine</dt><dd>{f.origin.creatorUsername} — « {f.origin.publicName ?? f.origin.title} »</dd></>)}
        <dt className="text-[var(--muted)]">Statut</dt><dd>{STATUS_LABELS[f.status]}</dd>
        <dt className="text-[var(--muted)]">Style</dt><dd>{styleName(f.style)}</dd>
        <dt className="text-[var(--muted)]">Proposé le</dt><dd>{fmtDate(f.submittedAt)}</dd>
        {f.validatedAt && (<><dt className="text-[var(--muted)]">Validé le</dt><dd>{fmtDate(f.validatedAt)}</dd></>)}
        <dt className="text-[var(--muted)]">Votes</dt><dd>👍 {f.positive} · 👎 {f.negative}</dd>
        {f.status === "validated" && (<><dt className="text-[var(--muted)]">Utilisations</dt><dd>{f.useCount}</dd></>)}
        {f.tags.length > 0 && (<><dt className="text-[var(--muted)]">Étiquettes</dt><dd>{f.tags.map((t) => `#${t}`).join(" ")}</dd></>)}
      </dl>
      {f.description && <p className="text-xs whitespace-pre-wrap">{f.description}</p>}
      {(f.status === "pending" || f.status === "in_review") && <VoteBar positive={f.positive} />}

      {isMod && (
        <div className="space-y-2 rounded-md border border-[var(--border)] p-2" data-testid="moderation-actions">
          <h4 className="flex items-center gap-1 text-xs font-semibold"><ShieldCheck size={13} /> Modération{typeof f.openReports === "number" && f.openReports > 0 ? ` — ${f.openReports} signalement(s) ouvert(s)` : ""}</h4>
          <textarea className={cx(fieldCls, "h-14 py-1")} placeholder="Motif (obligatoire pour un refus ou un retrait)" value={note} onChange={(e) => setNote(e.target.value)} data-testid="moderation-note" />
          <div className="flex flex-wrap gap-1">
            {f.status === "in_review" && <Button size="sm" variant="primary" onClick={() => void moderate("approve")} data-testid="moderation-approve">Valider et publier</Button>}
            {(f.status === "pending" || f.status === "in_review") && <Button size="sm" variant="danger" onClick={() => void moderate("reject")} data-testid="moderation-reject">Refuser</Button>}
            {f.status === "validated" && <Button size="sm" variant="danger" onClick={() => void moderate("remove")} data-testid="moderation-remove">Retirer de la publication</Button>}
          </div>
        </div>
      )}

      {me?.id !== f.creator.id && (f.status === "pending" || f.status === "in_review" || f.status === "validated") && (
        <div className="space-y-2 rounded-md border border-[var(--border)] p-2">
          <h4 className="flex items-center gap-1 text-xs font-semibold"><Flag size={13} /> Signaler ce cadre</h4>
          <select className={fieldCls} value={reason} onChange={(e) => setReason(e.target.value as keyof typeof REPORT_REASONS)} data-testid="report-reason">
            {Object.entries(REPORT_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <textarea className={cx(fieldCls, "h-14 py-1")} placeholder="Précisions (facultatif)" value={details} onChange={(e) => setDetails(e.target.value)} />
          <Button size="sm" onClick={() => void report()} data-testid="report-send">Envoyer le signalement</Button>
        </div>
      )}
      {msg && <p className="rounded-md bg-emerald-500/15 px-2 py-1.5 text-xs text-emerald-300" data-testid="frame-detail-msg">{msg}</p>}
      <ErrorText error={error} testId="frame-detail-error" />
    </section>
  );
}

/** Brouillons et cadres personnels (bibliothèque locale de cet appareil). */
function LocalFrames() {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  useEffect(() => {
    lib.listItems().then((all) => setItems(all.filter((i) => i.payload.kind === "frame"))).catch(() => setItems([]));
  }, []);
  return (
    <section className="space-y-2" data-testid="local-frames">
      <h3 className="text-xs font-semibold">Brouillons et cadres personnels <span className="font-normal text-[var(--muted)]">(privés, enregistrés sur cet appareil)</span></h3>
      {!items ? <Spinner label="Lecture de la bibliothèque…" /> : items.length === 0 ? (
        <p className="text-xs text-[var(--muted)]">Aucun cadre dans votre bibliothèque. Créez-en un avec l&apos;éditeur de cadres.</p>
      ) : (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {items.map((i) => (
            <li key={i.id} className="flex w-36 shrink-0 flex-col gap-1 rounded-md border border-[var(--border)] p-1.5 text-[11px]">
              <div className="checker flex h-24 items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i.thumbnail ? <img src={i.thumbnail} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-[var(--muted)]">Pas d&apos;aperçu</span>}
              </div>
              <span className="truncate">{i.name}</span>
              <Button size="sm" onClick={() => proposeLibraryItem(i)} data-testid="local-frame-propose">Proposer</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReportsPanel({ onChanged }: { onChanged: () => void }) {
  const [reports, setReports] = useState<ReportItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<{ reports: ReportItem[] }>("/api/moderation/reports").then((r) => setReports(r.reports)).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(load, [load]);
  return (
    <section className="space-y-2" data-testid="reports-panel">
      <h3 className="text-xs font-semibold">Signalements ouverts</h3>
      <ErrorText error={error} />
      {reports && reports.length === 0 && <p className="text-xs text-[var(--muted)]">Aucun signalement ouvert.</p>}
      <ul className="space-y-1">
        {reports?.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded-md border border-[var(--border)] px-2 py-1 text-xs" data-testid="report-item">
            <span className="flex-1">« {r.framePublicName ?? r.frameTitle} » — {REPORT_REASONS[r.reason as keyof typeof REPORT_REASONS] ?? r.reason} par {r.reporter}{r.details && ` : ${r.details}`} ({fmtDate(r.createdAt)})</span>
            <Button size="sm" variant="ghost" onClick={async () => {
              await api(`/api/moderation/reports/${r.id}/dismiss`, { body: {} }).catch((e) => setError(String(e)));
              load();
              onChanged();
            }}>Classer sans suite</Button>
          </li>
        ))}
      </ul>
      <h3 className="text-xs font-semibold">Cadres en modération ou signalés</h3>
    </section>
  );
}

