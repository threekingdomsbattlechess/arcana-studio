"use client";
import { Dialog } from "../ui/Dialog";
import { Kbd } from "../ui/primitives";

export const SHORTCUTS: [string, string][] = [
  ["V / H / T", "Sélection / Main / Texte"],
  ["R / E / Y / S", "Rectangle / Ellipse / Polygone / Étoile"],
  ["L / P", "Ligne / Tracé libre"],
  ["I", "Importer une image"],
  ["Espace (maintenu)", "Déplacer la vue"],
  ["Ctrl + molette", "Zoom autour du curseur"],
  ["+ / − / Ctrl+0 / Ctrl+1", "Zoom avant / arrière / ajuster / 100 %"],
  ["Ctrl+Z / Ctrl+Maj+Z (ou Ctrl+Y)", "Annuler / Rétablir"],
  ["Ctrl+S / Ctrl+Maj+S", "Enregistrer / Enregistrer sous"],
  ["Ctrl+O / Ctrl+E / Ctrl+Alt+N", "Ouvrir / Exporter / Nouveau projet"],
  ["Ctrl+C / Ctrl+X / Ctrl+V", "Copier / Couper / Coller"],
  ["Ctrl+Alt+C / Ctrl+Alt+V", "Copier / Coller le style"],
  ["Ctrl+D", "Dupliquer"],
  ["Ctrl+G / Ctrl+Maj+G", "Grouper / Dissocier"],
  ["Ctrl+] / Ctrl+[", "Avancer / Reculer (Maj : premier plan / arrière-plan)"],
  ["Suppr / Retour arrière", "Supprimer la sélection"],
  ["Flèches (Maj = ×10)", "Déplacer la sélection"],
  ["Ctrl+A / Échap", "Tout sélectionner / Désélectionner"],
  ["Maj + clic", "Ajouter/retirer de la sélection"],
  ["Ctrl + clic", "Sélectionner un élément dans un groupe"],
  ["Double-clic", "Éditer un texte / entrer dans un groupe"],
  ["Maj (en dessinant)", "Forme proportionnelle"],
  ["Alt (en déplaçant)", "Désactiver le magnétisme"],
  ["↑ / ↓ (liste des cartes)", "Carte précédente / suivante"],
  ["Tab / Maj+Tab", "Parcourir les commandes (restent dans la fenêtre ouverte)"],
  ["Échap (fenêtre ouverte)", "Fermer la fenêtre et revenir au bouton d'origine"],
  ["?", "Afficher cette aide"],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Raccourcis clavier" onClose={onClose} width={560}>
      <p className="mb-3 text-[11px] text-[var(--muted)]">Sur Mac, Ctrl correspond à ⌘.</p>
      <table className="w-full text-xs">
        <tbody>
          {SHORTCUTS.map(([k, d]) => (
            <tr key={k} className="border-b border-[var(--border)]">
              <td className="py-1.5 pr-3"><Kbd>{k}</Kbd></td>
              <td className="py-1.5">{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  );
}
