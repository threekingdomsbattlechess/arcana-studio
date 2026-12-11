import { databaseUrl, moderationMode } from "@/server/community/config";
import { VOTE_THRESHOLD } from "@/lib/community/rules";
import type { CommunityStatus } from "@/lib/community/types";
import { passwordResetAvailable } from "@/server/community/account";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** État de la communauté (aucune information sensible). */
export function GET() {
  const body: CommunityStatus = { configured: !!databaseUrl(), threshold: VOTE_THRESHOLD, moderation: moderationMode(), passwordReset: !!databaseUrl() && passwordResetAvailable() };
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}
