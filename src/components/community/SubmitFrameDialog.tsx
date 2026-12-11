"use client";
import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { Dialog } from "../ui/Dialog";
import { Button, cx } from "../ui/primitives";
import type { FrameSummary } from "@/lib/community/types";
import { STYLES } from "@/lib/templates/styles";
import { openCommunity, useCommunity } from "@/store/community";
import { framePreview } from "@/store/library-actions";
import { submitFrame } from "@/store/community-actions";
import { ErrorText, Spinner, fieldCls } from "./parts";

/** « Proposer mon cadre à la communauté » : version figée + données éditables + miniature. */
export function SubmitFrameDialog({ onClose }: { onClose: () => void }) {
  const source = useCommunity((s) => s.submitSource);
  const me = useCommunity((s) => s.me);
  const [title, setTitle] = useState(source?.defaultTitle ?? "");
  const [description, setDescription] = useState("");
  const [style, setStyle] = useState("fantasy");
  const [tags, setTags] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<FrameSummary | null>(null);

  useEffect(() => {
    if (source) framePreview(source.payload, 300).then(setPreview).catch(() => setPreview(null));
  }, [source]);
  if (!source) return null;
  const origin = source.payload.communityOriginId;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      setDone(await submitFrame(source.payload, { title: title.trim(), description, style, tags: tags.split(/[,#]/).map((t) => t.trim()).filter(Boolean) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Dialog title="Cadre proposé" onClose={onClose} width={460}
        footer={<><Button onClick={onClose}>Fermer</Button><Button variant="primary" onClick={() => openCommunity("mine")} data-testid="submit-see-mine">Voir mes cadres</Button></>}>
        <p className="text-sm" data-testid="submit-done">
          « {done.title} » est maintenant <strong>en attente de votes</strong> dans la galerie « Cadres à voter ». Il lui faut 20 votes positifs de comptes différents, puis la validation de la modération. Vous recevrez une notification à 5, 10, 15, 19 et 20 votes.
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog title="Proposer mon cadre à la communauté" onClose={onClose} width={620}
      footer={<Button variant="primary" disabled={busy || !title.trim()} onClick={() => void send()} data-testid="submit-send"><Send size={13} /> Proposer</Button>}>
      <div className="grid grid-cols-[180px_1fr] gap-4">
        <div className="checker flex h-60 items-center justify-center rounded-md">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview ? <img src={preview} alt="Miniature du cadre" className="max-h-full max-w-full object-contain" /> : <Spinner label="Miniature…" />}
        </div>
        <div className="space-y-2 text-xs">
          <p className="text-[var(--muted)]">Proposé par <strong className="text-[var(--text)]">{me?.username}</strong>. Une version figée sera enregistrée ; si elle est validée, elle prendra votre pseudonyme comme nom public (puis +01, +02…).</p>
          {origin && <p className="rounded-md bg-[var(--panel-3)] px-2 py-1" data-testid="submit-origin">Création dérivée de « {source.payload.communityOriginName} » : son créateur sera crédité. Les modifications doivent être significatives (contrôle de similarité).</p>}
          <label className="block">Titre de la proposition
            <input className={fieldCls} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} data-testid="submit-title" />
          </label>
          <label className="block">Style
            <select className={fieldCls} value={style} onChange={(e) => setStyle(e.target.value)} data-testid="submit-style">
              {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value="autre">Autre</option>
            </select>
          </label>
          <label className="block">Description (facultatif)
            <textarea className={cx(fieldCls, "h-16 py-1")} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="block">Étiquettes (séparées par des virgules)
            <input className={fieldCls} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="japonais, fleurs" />
          </label>
          {busy && <Spinner label="Envoi de la proposition…" />}
          <ErrorText error={error} testId="submit-error" />
        </div>
      </div>
    </Dialog>
  );
}
