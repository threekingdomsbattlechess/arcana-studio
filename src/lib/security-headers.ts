/**
 * En-têtes de sécurité HTTP appliqués à toutes les réponses (voir next.config.ts).
 * La CSP autorise les scripts en ligne générés par Next.js ('unsafe-inline') : sans nonce, c'est nécessaire
 * au rendu statique. Toutes les autres sources sont limitées à l'application elle-même.
 */
export function securityHeaders(dev: boolean, opts: { frameable?: boolean } = {}): { key: string; value: string }[] {
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // La page de création rapide (/forge) s'affiche dans l'espace « Créer », uniquement depuis le site lui-même
    opts.frameable ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
  ].join("; ");
  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: opts.frameable ? "SAMEORIGIN" : "DENY" },
    // Le lien de réinitialisation du mot de passe ne doit jamais fuiter dans l'en-tête Referer
    { key: "Referrer-Policy", value: "no-referrer" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    // HSTS n'a d'effet qu'en HTTPS ; à n'activer que derrière un vrai certificat (voir DEPLOIEMENT.md)
    ...(process.env.ENABLE_HSTS === "true" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
  ];
}
