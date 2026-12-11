"use client";
import { useEffect, useMemo, useState } from "react";
import { getState, useCard, useEditor, useProject } from "@/store/editor";
import type { Card, CardFace } from "@/lib/document/types";
import { exportPixelSize } from "@/lib/geometry/units";
import { canvasToBlob, downloadBlob, flatten, renderFaceCanvas, safeFilename } from "@/lib/export/raster";
import { faceToSvg } from "@/lib/export/svg";
import { cardsPdf, pdfPage, sameSize, sheetLayout, sheetPdf, type PdfPage, type SheetItem } from "@/lib/export/pdf";
import { zipFiles, type ZipEntry } from "@/lib/export/zip";
import { collectionCsv } from "@/lib/collection/collection";
import { faceThumbnail } from "../canvas/offscreen";
import { downloadProjectFile } from "@/store/persistence";
import { Dialog } from "../ui/Dialog";
import { Button, NumberField, Row, SelectField, Toggle } from "../ui/primitives";

type Format = "png" | "webp" | "jpeg" | "svg" | "pdf";
type Faces = "front" | "back" | "both";
type PdfLayout = "cards" | "A4" | "Letter";
type Scope = "active" | "all" | "selection";

/** Faces exportées d'une carte selon le choix (une carte sans verso n'exporte que son recto en « recto et verso »). */
function facesOf(card: Card, faces: Faces): CardFace[] {
  if (faces === "both") return card.faces;
  if (faces === "back") return card.faces[1] ? [card.faces[1]] : [];
  return [card.faces[0]!];
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const card = useCard();
  const project = useProject();
  const assets = useEditor((s) => s.assets);
  const activeFaceId = useEditor((s) => s.activeFaceId);
  const exportCardIds = useEditor((s) => s.exportCardIds);
  const [scope, setScope] = useState<Scope>(exportCardIds?.length ? "selection" : "active");
  const [format, setFormat] = useState<Format>("png");
  const [faces, setFaces] = useState<Faces>(card?.faces[1]?.id === activeFaceId ? "back" : "front");
  const [dpi, setDpi] = useState(300);
  const [transparent, setTransparent] = useState(card?.faces[0]?.background.kind === "none");
  const [bleed, setBleed] = useState(false);
  const [quality, setQuality] = useState(92);
  const [pdfLayout, setPdfLayout] = useState<PdfLayout>("cards");
  const [copies, setCopies] = useState(exportCardIds?.length ? 1 : 9);
  const [cropMarks, setCropMarks] = useState(true);
  const [gap, setGap] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<string[]>([]);

  const cards = useMemo<Card[]>(() => {
    if (!project || !card) return [];
    if (scope === "all") return project.cards;
    if (scope === "selection" && exportCardIds) return exportCardIds.map((id) => project.cards.find((c) => c.id === id)).filter((c): c is Card => !!c);
    return [card];
  }, [project, card, scope, exportCardIds]);
  const multi = cards.length > 1;
  const anyBack = cards.some((c) => c.faces.length > 1);
  const jobs = useMemo(() => cards.flatMap((c) => facesOf(c, faces).map((f) => ({ card: c, face: f }))), [cards, faces]);

  // Prévisualisation (6 premières faces)
  useEffect(() => {
    let alive = true;
    Promise.all(jobs.slice(0, 6).map((j) => faceThumbnail(j.card, j.face, assets, 160))).then((p) => alive && setPreview(p)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [jobs, assets]);

  if (!card || !project) return null;
  const ref = cards[0] ?? card;
  const bleedOf = (c: Card) => (bleed ? c.bleedMm : 0);
  const px = exportPixelSize(ref.widthMm + 2 * bleedOf(ref), ref.heightMm + 2 * bleedOf(ref), dpi);
  const raster = format === "png" || format === "webp" || format === "jpeg";
  const alpha = format !== "jpeg";
  const sheet = format === "pdf" && pdfLayout !== "cards";
  const uniform = sameSize(cards.map((c) => ({ widthMm: c.widthMm + 2 * bleedOf(c), heightMm: c.heightMm + 2 * bleedOf(c) })));
  const layout = sheet ? sheetLayout(pdfLayout === "A4" ? 210 : 215.9, pdfLayout === "A4" ? 297 : 279.4, ref.widthMm + 2 * bleedOf(ref), ref.heightMm + 2 * bleedOf(ref), gap, 8) : null;
  const totalCopies = copies * cards.length;
  const base = multi ? safeFilename(project.collection.name || project.title) : `${safeFilename(project.title)}-${safeFilename(card.name)}`;
  const fileBase = (c: Card) => [c.metadata.number, safeFilename(c.name)].filter(Boolean).join("-");
  const faceSuffix = (c: Card, f: CardFace) => (c.faces.length > 1 ? `-${safeFilename(f.label)}` : "");
  const problem =
    jobs.length === 0 ? (faces === "back" ? "Aucune des cartes choisies n'a de verso." : "Aucune carte à exporter.")
    : sheet && !uniform ? "Les cartes choisies n'ont pas toutes le même format : une planche demande un format unique (exportez-les séparément)."
    : sheet && layout?.perPage === 0 ? "La carte est trop grande pour cette feuille."
    : null;

  const render = (c: Card, f: CardFace) => renderFaceCanvas({ card: c, face: f, assets, dpi, transparentBackground: alpha && transparent, includeBleed: bleed });

  const run = async () => {
    getState().setEditingText(null);
    try {
      setBusy("Préparation…");
      await new Promise((r) => setTimeout(r, 30));
      if (raster || format === "svg") {
        const files: ZipEntry[] = [];
        let i = 0;
        for (const { card: c, face: f } of jobs) {
          setBusy(`Rendu ${++i} / ${jobs.length}…`);
          const name = `${multi ? fileBase(c) : base}${faceSuffix(c, f)}`;
          if (format === "svg") {
            files.push({ name: `${name}.svg`, data: faceToSvg(c, f, assets, project.assets, { hideBackground: alpha && transparent, includeBleed: bleed }) });
          } else {
            let cv = await render(c, f);
            if (format === "jpeg") cv = flatten(cv, "#FFFFFF");
            const blob = await canvasToBlob(cv, format, quality / 100);
            files.push({ name: `${name}-${dpi}dpi.${format === "jpeg" ? "jpg" : format}`, data: new Uint8Array(await blob.arrayBuffer()) });
          }
        }
        if (multi) {
          setBusy("Création de l'archive…");
          files.push({ name: "liste-des-cartes.csv", data: collectionCsv(cards) });
          const zip = zipFiles(files);
          downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), `${base}-${format}.zip`);
          getState().toast(`Archive ZIP exportée : ${jobs.length} image(s) de ${cards.length} cartes`, "success");
        } else {
          for (const f of files) downloadBlob(new Blob([f.data as BlobPart], { type: format === "svg" ? "image/svg+xml" : `image/${format}` }), f.name);
          getState().toast(format === "svg" ? "Export SVG terminé" : `Export ${format.toUpperCase()} terminé (${px.width} × ${px.height} px${files.length > 1 ? `, ${files.length} fichiers` : ""})`, "success");
        }
      } else if (!sheet) {
        const pages: PdfPage[] = [];
        let i = 0;
        for (const { card: c, face: f } of jobs) {
          setBusy(`Rendu ${++i} / ${jobs.length}…`);
          pages.push(pdfPage(await render(c, f), c.widthMm + 2 * bleedOf(c), c.heightMm + 2 * bleedOf(c)));
        }
        setBusy("Création du PDF…");
        downloadBlob(cardsPdf(pages), `${base}.pdf`);
        getState().toast(`PDF exporté (${pages.length} page${pages.length > 1 ? "s" : ""})`, "success");
      } else {
        const items: SheetItem[] = [];
        let i = 0;
        for (const c of cards) {
          setBusy(`Rendu ${++i} / ${cards.length}…`);
          const fs = facesOf(c, faces === "back" ? "both" : faces);
          const w = c.widthMm + 2 * bleedOf(c), h = c.heightMm + 2 * bleedOf(c);
          const front = faces === "back" ? fs[1] : fs[0];
          if (!front) continue;
          items.push({
            front: pdfPage(await render(c, front), w, h),
            back: faces === "both" && fs[1] ? pdfPage(await render(c, fs[1]), w, h) : undefined,
            copies,
          });
        }
        setBusy("Création des planches…");
        const res = sheetPdf({ items, sheet: pdfLayout as "A4" | "Letter", gapMm: gap, cropMarks, bleedMm: bleed ? ref.bleedMm : 0 });
        downloadBlob(res.blob, `${base}-planche-${pdfLayout}.pdf`);
        getState().toast(`Planche exportée : ${res.layout.perPage} cartes par page, ${res.pages} page(s)`, "success");
      }
      onClose();
    } catch (e) {
      getState().toast(`Export impossible : ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(null);
    }
  };

  const scopeOptions: { value: Scope; label: string }[] = [
    { value: "active", label: `Carte active (${card.name})` },
    { value: "all", label: `Toutes les cartes du projet (${project.cards.length})` },
    ...(exportCardIds?.length ? [{ value: "selection" as Scope, label: `Sélection de la collection (${exportCardIds.length})` }] : []),
  ];

  return (
    <Dialog title="Exporter" onClose={onClose} width={660} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!!busy || !!problem} onClick={() => void run()} data-testid="do-export">{busy ?? "Exporter"}</Button></>}>
      <div className="flex gap-4">
        <div className="min-w-0 flex-1 space-y-3">
          {project.cards.length > 1 && (
            <Row label="Cartes">
              <SelectField label="Cartes à exporter" testId="export-scope" value={scope} options={scopeOptions} onChange={(s) => { setScope(s); if (s !== "active" && copies === 9) setCopies(1); }} />
            </Row>
          )}
          <Row label="Format">
            <SelectField label="Format d'export" testId="export-format" value={format} options={[
              { value: "png", label: "PNG (transparence)" },
              { value: "webp", label: "WebP (transparence)" },
              { value: "jpeg", label: "JPEG (sans transparence)" },
              { value: "svg", label: "SVG (vectoriel)" },
              { value: "pdf", label: "PDF (impression)" },
            ]} onChange={setFormat} />
          </Row>
          <Row label="Faces">
            <SelectField label="Faces à exporter" testId="export-faces" value={anyBack ? faces : "front"} options={anyBack ? [{ value: "front", label: "Recto seul" }, { value: "back", label: "Verso seul" }, { value: "both", label: "Recto et verso" }] : [{ value: "front", label: "Recto (pas de verso)" }]} onChange={setFaces} />
          </Row>
          {format !== "svg" && (
            <Row label="Résolution">
              <SelectField label="Résolution" value={String(dpi)} options={[{ value: "72", label: "72 DPI (écran)" }, { value: "150", label: "150 DPI" }, { value: "300", label: "300 DPI (impression)" }, { value: "600", label: "600 DPI" }]} onChange={(v) => setDpi(parseInt(v, 10))} />
            </Row>
          )}
          {raster && <p className="text-xs text-[var(--muted)]" data-testid="export-size">Taille : {px.width} × {px.height} px pour {ref.widthMm + 2 * bleedOf(ref)} × {ref.heightMm + 2 * bleedOf(ref)} mm{multi && !uniform ? " (première carte ; les formats diffèrent)" : ""}.</p>}
          {multi && (raster || format === "svg") && <p className="text-xs text-[var(--muted)]" data-testid="export-zip-info">{jobs.length} fichier(s) réunis dans une archive ZIP, avec la liste des cartes (CSV).</p>}
          {alpha ? (
            <Toggle label="Fond transparent (masque le fond de la carte)" testId="export-transparent" checked={transparent} onChange={setTransparent} />
          ) : (
            <p className="text-xs text-[var(--muted)]">Le JPEG ne gère pas la transparence : les zones transparentes seront blanches.</p>
          )}
          <Toggle label={`Inclure le fond perdu (${ref.bleedMm} mm de chaque côté)`} testId="export-bleed" checked={bleed} onChange={setBleed} />
          {(format === "jpeg" || format === "webp") && (
            <Row label="Qualité"><NumberField label="Qualité" value={quality} min={10} max={100} decimals={0} suffix="%" onChange={setQuality} /></Row>
          )}
          {format === "pdf" && (
            <div className="space-y-2 rounded-lg border border-[var(--border)] p-2">
              <Row label="Mise en page">
                <SelectField label="Mise en page PDF" testId="export-pdf-layout" value={pdfLayout} options={[{ value: "cards", label: "Une page par face (format carte)" }, { value: "A4", label: "Planche A4" }, { value: "Letter", label: "Planche Lettre US" }]} onChange={setPdfLayout} />
              </Row>
              {sheet && (
                <>
                  <Row label={multi ? "Ex. par carte" : "Exemplaires"}><NumberField label={multi ? "Exemplaires de chaque carte" : "Nombre d'exemplaires"} testId="export-copies" value={copies} min={1} max={500} decimals={0} onChange={setCopies} /></Row>
                  <Row label="Espacement"><NumberField label="Espacement entre cartes" value={gap} min={0} max={20} suffix="mm" onChange={setGap} /></Row>
                  <Toggle label="Traits de coupe" checked={cropMarks} onChange={setCropMarks} />
                  {layout && !problem && <p className="text-xs text-[var(--muted)]" data-testid="sheet-info">{layout.cols} × {layout.rows} = {layout.perPage} cartes par page · {totalCopies} carte(s) · {Math.ceil(totalCopies / Math.max(1, layout.perPage))} feuille(s){faces === "both" && anyBack ? " · verso en miroir sur la page suivante (impression recto verso, bord long)" : ""}</p>}
                </>
              )}
              <p className="text-[11px] text-[var(--muted)]">Dans le PDF, chaque face est une image à la résolution choisie, aux dimensions exactes en mm.</p>
            </div>
          )}
          {format === "svg" && <p className="text-[11px] text-[var(--muted)]">Formes, textes et dégradés restent vectoriels ; les images importées sont intégrées telles quelles. Approximations : lissage des tracés, texte justifié aligné à gauche, police requise sur l&apos;ordinateur qui ouvre le fichier.</p>}
          {problem && <p className="rounded border border-red-500/50 bg-red-500/10 p-2 text-xs" role="alert" data-testid="export-problem">{problem}</p>}
          <hr className="border-[var(--border)]" />
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--muted)]">Fichier de projet éditable (toutes les cartes)</span>
            <Button size="sm" onClick={downloadProjectFile}>Télécharger .arcana.json</Button>
          </div>
        </div>
        <div className="w-40 shrink-0 space-y-2" aria-label="Prévisualisation">
          <div className="text-[11px] font-semibold text-[var(--muted)]">Aperçu{jobs.length > 6 ? ` (6 / ${jobs.length})` : ""}</div>
          {preview.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt={`Aperçu ${jobs[i]?.card.name ?? ""} ${jobs[i]?.face.label ?? ""}`} className="w-full rounded border border-[var(--border)]" style={{ background: "repeating-conic-gradient(#ccc 0% 25%, #fff 0% 50%) 50% / 12px 12px" }} />
          ))}
        </div>
      </div>
    </Dialog>
  );
}
