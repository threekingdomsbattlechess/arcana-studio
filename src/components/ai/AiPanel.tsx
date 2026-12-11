"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Columns2, FileText, Frame, ImagePlus, Loader2, ScanSearch, Send, Sparkles, Undo2, Wand2, X } from "lucide-react";
import { useAi, type ChatMessage, type Proposal } from "@/store/ai";
import { applyProposal, refreshAiStatus, rejectProposal, sendAssist, undoProposal, verifyCurrentLayout } from "@/store/ai-actions";
import { useEditor, useLayers } from "@/store/editor";
import { useSettings } from "@/store/settings";
import { findLayer } from "@/lib/document/tree";
import type { AiCapability, AiImageTask } from "@/lib/ai/protocol";
import { Button, IconButton, cx } from "../ui/primitives";
import { AiUsageLine } from "./AiUsageDialog";

const PROVIDER_LABEL: Record<string, string> = { anthropic: "Claude (Anthropic)", openai: "OpenAI" };

function CapabilityLine({ label, cap, testId }: { label: string; cap: AiCapability | undefined; testId: string }) {
  if (!cap) return null;
  return (
    <li className="flex items-start gap-1.5" data-testid={testId} data-available={cap.available}>
      <span className={cx("mt-1 h-2 w-2 shrink-0 rounded-full", cap.available ? "bg-emerald-500" : "bg-red-500")} aria-hidden />
      <span>
        <span className="font-medium">{label} : </span>
        {cap.available ? (
          <span>{PROVIDER_LABEL[cap.provider ?? ""] ?? cap.provider} — {cap.model}</span>
        ) : (
          <span className="text-[var(--muted)]">indisponible. {cap.reason}</span>
        )}
      </span>
    </li>
  );
}

export function AiStatusBlock() {
  const status = useAi((s) => s.status);
  const statusError = useAi((s) => s.statusError);
  const code = useSettings((s) => s.aiAccessCode);
  if (statusError) return <p className="text-[11px] text-red-400" data-testid="ai-status-error">État de l'IA inconnu : {statusError}</p>;
  if (!status) return <p className="text-[11px] text-[var(--muted)]">Vérification de la configuration…</p>;
  return (
    <div className="space-y-1.5">
      <ul className="space-y-1 text-[11px]" data-testid="ai-status">
        <CapabilityLine label="Conversation et modifications" cap={status.chat} testId="ai-cap-chat" />
        <CapabilityLine label="Images (génération et retouche)" cap={status.imageGeneration} testId="ai-cap-image" />
      </ul>
      {status.accessCodeRequired && !code && (
        <p className="rounded bg-amber-500/15 px-2 py-1 text-[11px] text-amber-300">Le serveur exige un code d'accès IA : saisissez-le dans Paramètres.</p>
      )}
    </div>
  );
}

function ProposalCard({ p }: { p: Proposal }) {
  const busy = useAi((s) => s.busy);
  const comparison = useAi((s) => s.comparison);
  const openAiDialog = useAi((s) => s.openAiDialog);
  const list = (title: string, items: { id: string; name: string }[], cls: string) =>
    items.length > 0 && (
      <div>
        <span className={cx("font-medium", cls)}>{title} :</span> {items.map((i) => i.name).join(", ")}
      </div>
    );
  return (
    <div className="mt-1.5 space-y-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-2)] p-2 text-[11px]" data-testid="ai-proposal" data-status={p.status}>
      <div className="font-semibold">{p.ops.length} opération{p.ops.length > 1 ? "s" : ""} validée{p.ops.length > 1 ? "s" : ""}</div>
      {list("Modifié", p.modified, "text-sky-400")}
      {list("Ajouté", p.added, "text-emerald-400")}
      {list("Supprimé", p.removed, "text-red-400")}
      {p.backgroundChanged && <div><span className="font-medium text-sky-400">Fond</span> de la face modifié</div>}
      <div className="text-[var(--muted)]">Les autres calques ne sont pas touchés.</div>
      {p.status === "pending" && (
        <div className="flex gap-1.5 pt-1">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void applyProposal(p.id)} data-testid="ai-apply"><Check size={13} /> Appliquer</Button>
          <Button size="sm" onClick={() => rejectProposal(p.id)} data-testid="ai-reject"><X size={13} /> Refuser</Button>
        </div>
      )}
      {p.status === "applied" && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-emerald-400">Appliquée</span>
          <Button size="sm" onClick={() => undoProposal(p.id)} data-testid="ai-undo"><Undo2 size={13} /> Annuler</Button>
          {comparison && <Button size="sm" onClick={() => openAiDialog("compare")} data-testid="ai-compare"><Columns2 size={13} /> Avant / après</Button>}
        </div>
      )}
      {p.status === "rejected" && <div className="text-[var(--muted)]">Refusée : rien n'a été modifié.</div>}
      {p.status === "undone" && <div className="text-[var(--muted)]">Annulée.</div>}
    </div>
  );
}

function ImageTaskButtons({ tasks }: { tasks: AiImageTask[] }) {
  const openAiDialog = useAi((s) => s.openAiDialog);
  const imageOk = useAi((s) => s.status?.imageEdit.available ?? false);
  return (
    <div className="mt-1.5 space-y-1 rounded-md border border-dashed border-[var(--border)] p-2 text-[11px]">
      <div className="text-[var(--muted)]">Retouche d'image proposée (système B, payante côté fournisseur) :</div>
      {tasks.map((t, i) => (
        <Button
          key={i}
          size="sm"
          disabled={!imageOk}
          title={imageOk ? undefined : "Aucun générateur d'images configuré"}
          data-testid="ai-image-task"
          onClick={() =>
            t.kind === "generate"
              ? openAiDialog("images", { prompt: t.prompt })
              : openAiDialog("retouch", { layerId: t.targetId ?? undefined, prompt: t.prompt, mode: t.kind === "remove_background" ? "remove_background" : "edit" })
          }
        >
          <Wand2 size={13} /> {t.kind === "generate" ? "Générer" : t.kind === "remove_background" ? "Supprimer le fond" : "Retoucher"} : {t.prompt.slice(0, 60)}
        </Button>
      ))}
    </div>
  );
}

function Message({ m }: { m: ChatMessage }) {
  const proposal = useAi((s) => (m.proposalId ? s.proposals[m.proposalId] : undefined));
  return (
    <li className={cx("rounded-lg px-2.5 py-1.5 text-xs", m.role === "user" ? "ml-6 bg-[var(--accent)]/20" : m.role === "error" ? "border border-red-500/40 bg-red-500/10 text-red-300" : "mr-2 bg-[var(--panel-2)]")} data-testid={`ai-msg-${m.role}`}>
      <div className="whitespace-pre-wrap">{m.text}</div>
      {proposal && <ProposalCard p={proposal} />}
      {m.imageTasks && m.imageTasks.length > 0 && <ImageTaskButtons tasks={m.imageTasks} />}
    </li>
  );
}

export function AiPanel() {
  const status = useAi((s) => s.status);
  const messages = useAi((s) => s.messages);
  const busy = useAi((s) => s.busy);
  const comparison = useAi((s) => s.comparison);
  const openAiDialog = useAi((s) => s.openAiDialog);
  const selectedIds = useEditor((s) => s.selectedIds);
  const layers = useLayers();
  const setSettings = useSettings((s) => s.set);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    void refreshAiStatus();
  }, []);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length, busy]);

  const chatOk = status?.chat.available ?? false;
  const imageOk = status?.imageGeneration.available ?? false;
  const selImage = selectedIds.length === 1 ? findLayer(layers, selectedIds[0]!)?.layer : undefined;
  const send = () => {
    if (!text.trim()) return;
    void sendAssist(text);
    setText("");
  };

  return (
    <aside aria-label="Assistant IA" className="flex w-80 shrink-0 flex-col border-l border-[var(--border)] bg-[var(--panel)]" data-testid="ai-panel">
      <header className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold"><Sparkles size={14} /> Assistant IA</h2>
        <IconButton label="Fermer l'assistant" onClick={() => setSettings({ showAiPanel: false })}><X size={14} /></IconButton>
      </header>
      <div className="space-y-2 border-b border-[var(--border)] p-3">
        <AiStatusBlock />
        <AiUsageLine />
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" disabled={!chatOk} onClick={() => openAiDialog("create")} data-testid="ai-open-create"><Sparkles size={13} /> Créer une carte</Button>
          <Button size="sm" disabled={!chatOk} onClick={() => openAiDialog("frames")} data-testid="ai-open-frames"><Frame size={13} /> Générer un cadre</Button>
          <Button size="sm" disabled={!chatOk} onClick={() => openAiDialog("analyze")} data-testid="ai-open-analyze"><ScanSearch size={13} /> Analyser une carte</Button>
          <Button size="sm" disabled={!chatOk} onClick={() => openAiDialog("text")} data-testid="ai-open-text"><FileText size={13} /> Textes</Button>
          <Button size="sm" disabled={!imageOk} onClick={() => openAiDialog("images")} data-testid="ai-open-images"><ImagePlus size={13} /> Illustration</Button>
          <Button size="sm" disabled={!imageOk || selImage?.type !== "image"} title={selImage?.type === "image" ? undefined : "Sélectionnez un calque image"} onClick={() => openAiDialog("retouch", { layerId: selImage?.id })} data-testid="ai-open-retouch"><Wand2 size={13} /> Retoucher</Button>
        </div>
        <Button
          size="sm"
          className="w-full"
          onClick={async () => {
            const r = await verifyCurrentLayout();
            if (!r) return;
            const toast = useEditor.getState().toast;
            if (!r.fixes.length && !r.warnings.length) toast("Mise en page correcte : aucun débordement ni chevauchement.", "success");
            else toast([...r.fixes, ...r.warnings].join(" "), r.warnings.length ? "error" : "success");
          }}
          data-testid="ai-verify-layout"
          title="Ajuste les textes à leur zone, supprime les chevauchements et ramène les ornements dans les marges (annulable)"
        >
          <ScanSearch size={13} /> Vérifier la mise en page
        </Button>
        {comparison && <Button size="sm" className="w-full" onClick={() => openAiDialog("compare")} data-testid="ai-open-compare"><Columns2 size={13} /> Avant / après : {comparison.label.slice(0, 30)}</Button>}
      </div>
      <ul ref={listRef} className="scroll-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite" data-testid="ai-messages">
        {messages.length === 0 && (
          <li className="text-[11px] text-[var(--muted)]">
            Décrivez une modification : « Mets le cadre en rose pastel », « Agrandis l'illustration de 15 % », « Rends uniquement le contour extérieur noir ». L'assistant propose des opérations précises que vous acceptez ou refusez ; seuls les calques concernés changent.
          </li>
        )}
        {messages.map((m) => <Message key={m.id} m={m} />)}
        {busy && <li className="flex items-center gap-2 text-[11px] text-[var(--muted)]" data-testid="ai-busy"><Loader2 size={13} className="animate-spin" /> L'assistant réfléchit…</li>}
      </ul>
      <div className="border-t border-[var(--border)] p-3">
        <div className="mb-1 text-[10px] text-[var(--muted)]" data-testid="ai-selection">
          {selectedIds.length ? `${selectedIds.length} calque(s) sélectionné(s) : « ce calque » les désigne.` : "Aucune sélection : nommez l'élément à modifier."}
        </div>
        <div className="flex gap-1.5">
          <textarea
            aria-label="Demande à l'assistant"
            data-testid="ai-input"
            rows={2}
            value={text}
            disabled={!chatOk}
            placeholder={chatOk ? "Votre demande…" : "Assistant indisponible : aucune API configurée"}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            className="min-w-0 flex-1 resize-none rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1 text-xs"
          />
          <IconButton label="Envoyer" disabled={!chatOk || busy || !text.trim()} onClick={send} data-testid="ai-send"><Send size={15} /></IconButton>
        </div>
      </div>
    </aside>
  );
}
