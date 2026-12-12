"use client";
import { useEffect, useState } from "react";
import { useEditor } from "@/store/editor";
import { useSettings } from "@/store/settings";
import { useAutosave } from "@/store/persistence";
import { TopBar } from "./TopBar";
import { ToolPanel } from "./panels/ToolPanel";
import { LayersPanel } from "./panels/LayersPanel";
import { HistoryPanel } from "./panels/HistoryPanel";
import { PropertiesPanel } from "./panels/PropertiesPanel";
import { Workspace } from "./workspace/Workspace";
import { StartScreen } from "./StartScreen";
import { Dialogs } from "./dialogs/Dialogs";
import { Toasts } from "./Toasts";
import { AiPanel } from "./ai/AiPanel";
import { AiDialogs } from "./ai/AiDialogs";
import { CommunityDialogs } from "./community/CommunityDialogs";
import { CardWizardDialog } from "./wizard/CardWizardDialog";
import { CardsPanel } from "./collection/CardsPanel";
import { useShortcuts } from "./useShortcuts";
import { cx } from "./ui/primitives";

function LeftPanel() {
  const [tab, setTab] = useState<"layers" | "cards" | "history">("layers");
  return (
    <aside aria-label="Calques et historique" className="flex w-52 shrink-0 flex-col border-r xl:w-60 border-[var(--border)] bg-[var(--panel)]">
      <div className="flex border-b border-[var(--border)]" role="tablist">
        {(["layers", "cards", "history"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`left-tab-${t}`} className={cx("flex-1 py-2 text-xs", tab === t ? "border-b-2 border-[var(--accent)] font-semibold" : "text-[var(--muted)]")}>
            {t === "layers" ? "Calques" : t === "cards" ? "Cartes" : "Historique"}
          </button>
        ))}
      </div>
      {tab === "layers" ? <LayersPanel /> : tab === "cards" ? <CardsPanel /> : <HistoryPanel />}
    </aside>
  );
}

export function App() {
  const hasProject = useEditor((s) => !!s.history);
  const theme = useSettings((s) => s.theme);
  const showLeft = useSettings((s) => s.showLeftPanel);
  const showRight = useSettings((s) => s.showRightPanel);
  const showAi = useSettings((s) => s.showAiPanel);
  const [hydrated, setHydrated] = useState(false);
  useAutosave();
  useShortcuts();
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  if (!hydrated) return null;
  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <TopBar />
      {hasProject ? (
        <div className="flex min-h-0 flex-1">
          <ToolPanel />
          {showLeft && <LeftPanel />}
          <Workspace />
          {showRight && <PropertiesPanel />}
          {showAi && <AiPanel />}
        </div>
      ) : (
        <StartScreen />
      )}
      <Dialogs />
      <AiDialogs />
      <CardWizardDialog />
      <CommunityDialogs />
      <Toasts />
    </div>
  );
}
