"use client";
import { useEditor } from "@/store/editor";
import { NewProjectDialog } from "./NewProjectDialog";
import { OpenDialog } from "./OpenDialog";
import { ExportDialog } from "./ExportDialog";
import { SettingsDialog } from "./SettingsDialog";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { VersionsDialog } from "./VersionsDialog";
import { SaveAsDialog } from "./SaveAsDialog";
import { TemplatesDialog } from "./TemplatesDialog";
import { LibraryDialog } from "./LibraryDialog";
import { SaveToLibraryDialog } from "./SaveToLibraryDialog";
import { CollectionDialog } from "../collection/CollectionDialog";

import { ShapeLibraryDialog } from "./ShapeLibraryDialog";

export function Dialogs() {
  const dialog = useEditor((s) => s.dialog);
  const close = () => useEditor.getState().openDialog(null);
  switch (dialog) {
    case "new": return <NewProjectDialog onClose={close} />;
    case "open": return <OpenDialog onClose={close} />;
    case "export": return <ExportDialog onClose={close} />;
    case "settings": return <SettingsDialog onClose={close} />;
    case "shortcuts": return <ShortcutsDialog onClose={close} />;
    case "versions": return <VersionsDialog onClose={close} />;
    case "saveAs": return <SaveAsDialog onClose={close} />;
    case "templates": return <TemplatesDialog onClose={close} />;
    case "library": return <LibraryDialog onClose={close} />;
    case "collection": return <CollectionDialog onClose={close} />;
    case "shapes": return <ShapeLibraryDialog onClose={close} />;
    case "saveFrame":
    case "saveTemplate":
    case "saveElement":
    case "savePalette":
      return <SaveToLibraryDialog key={dialog} kind={dialog} onClose={() => {
        const st = useEditor.getState();
        // L'enregistrement est asynchrone : ne pas fermer un autre dialogue ouvert entre-temps.
        if (st.dialog !== dialog) return;
        st.openDialog(dialog === "saveFrame" && st.history?.entries[0]?.project.kind === "frame" ? null : "library");
      }} />;
    default: return null;
  }
}
