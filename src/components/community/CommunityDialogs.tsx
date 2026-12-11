"use client";
import { useEffect, useState } from "react";
import { initCommunity, useCommunity } from "@/store/community";
import { AuthDialog } from "./AuthDialog";
import { CommunityDialog } from "./CommunityDialog";
import { ProfileDialog } from "./ProfileDialog";
import { SubmitFrameDialog } from "./SubmitFrameDialog";
import { CloudDialog } from "./CloudDialog";
import { AccountDialog } from "./AccountDialog";
import { ResetPasswordDialog } from "./ResetPasswordDialog";

export function CommunityDialogs() {
  const open = useCommunity((s) => s.open);
  const set = useCommunity((s) => s.set);
  const [resetToken, setResetToken] = useState<string | null>(null);
  useEffect(() => {
    void initCommunity();
    // Lien de réinitialisation reçu par e-mail : le jeton est retiré de l'adresse aussitôt lu
    const url = new URL(window.location.href);
    const t = url.searchParams.get("reset");
    if (t) {
      setResetToken(t);
      url.searchParams.delete("reset");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }, []);
  if (resetToken) return <ResetPasswordDialog token={resetToken} onClose={() => setResetToken(null)} />;
  const close = () => set({ open: null, afterLogin: null });
  switch (open) {
    case "community": return <CommunityDialog onClose={close} />;
    case "auth": return <AuthDialog onClose={close} />;
    case "profile": return <ProfileDialog onClose={close} />;
    case "submit": return <SubmitFrameDialog onClose={close} />;
    case "cloud": return <CloudDialog onClose={close} />;
    case "account": return <AccountDialog onClose={close} />;
    default: return null;
  }
}
