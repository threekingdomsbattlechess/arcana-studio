import { expect, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import fs from "node:fs";

export const CARD_W = (63 / 25.4) * 300;
export const CARD_H = (88 / 25.4) * 300;

export async function newProject(page: Page, opts: { starter?: boolean; background?: "white" | "black" | "transparent" } = {}) {
  await page.goto("/");
  await page.getByTestId(opts.starter ? "start-template" : "start-blank").click();
  if (opts.background) {
    await page.getByRole("combobox", { name: "Fond de carte" }).selectOption(opts.background);
  }
  await page.getByTestId("create-project").click();
  await expect(page.getByTestId("workspace").locator("canvas").first()).toBeVisible();
  await expect(page.getByTestId("save-status")).toHaveText("Enregistré");
}

/** Convertit des coordonnées carte (unités document) en coordonnées écran. */
export async function toScreen(page: Page, x: number, y: number) {
  const box = (await page.getByTestId("workspace").boundingBox())!;
  const zoomText = (await page.getByTestId("zoom-select").locator("option").first().textContent()) ?? "100";
  const zoom = parseInt(zoomText, 10) / 100;
  // La vue est centrée sur la carte à l'ouverture (« Ajuster à l'écran »)
  const left = box.x + (box.width - CARD_W * zoom) / 2;
  const top = box.y + (box.height - CARD_H * zoom) / 2;
  return { x: left + x * zoom, y: top + y * zoom, zoom };
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

export interface AnyLayer {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  [k: string]: unknown;
}

/** Télécharge le fichier de projet natif et le lit (état réel du document). */
export async function readProject(page: Page) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("btn-download-project").click()]);
  const file = await dl.path();
  const json = JSON.parse(fs.readFileSync(file!, "utf8"));
  return json as { project: { title: string; cards: { faces: { layers: AnyLayer[]; background: unknown }[] }[]; assets: Record<string, unknown> }; assetData: Record<string, string> };
}

export async function layersOf(page: Page): Promise<AnyLayer[]> {
  return (await readProject(page)).project.cards[0]!.faces[0]!.layers;
}

export async function selectLayer(page: Page, name: string) {
  await page.getByTestId(`layer-row-${name}`).click();
}

export async function setField(page: Page, testId: string, value: string) {
  const f = page.getByTestId(testId);
  await f.fill(value);
  await f.press("Enter");
}

export async function exportPng(page: Page, opts: { transparent?: boolean; dpi?: string } = {}) {
  await page.getByTestId("btn-export").click();
  if (opts.dpi) await page.getByRole("combobox", { name: "Résolution" }).selectOption(opts.dpi);
  if (opts.transparent !== undefined) await page.getByTestId("export-transparent").setChecked(opts.transparent);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("do-export").click()]);
  const buf = fs.readFileSync((await dl.path())!);
  return { png: PNG.sync.read(buf), name: dl.suggestedFilename() };
}

export function pixel(png: PNG, x: number, y: number) {
  const i = (png.width * Math.round(y) + Math.round(x)) * 4;
  return { r: png.data[i]!, g: png.data[i + 1]!, b: png.data[i + 2]!, a: png.data[i + 3]! };
}

/** PNG de test 40×20 : moitié gauche rouge, moitié droite bleue. */
export function makeTestPng(): Buffer {
  const png = new PNG({ width: 40, height: 20 });
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 40; x++) {
      const i = (40 * y + x) * 4;
      png.data[i] = x < 20 ? 220 : 20;
      png.data[i + 1] = 20;
      png.data[i + 2] = x < 20 ? 20 : 220;
      png.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

export async function download(page: Page, click: () => Promise<void>) {
  const [dl] = await Promise.all([page.waitForEvent("download"), click()]);
  return { buf: fs.readFileSync((await dl.path())!), name: dl.suggestedFilename() };
}

export function pdfPageCount(buf: Buffer): number {
  return (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
}
