/** Serveur SMTP minimal pour les tests : accepte les messages et les garde en mémoire (aucun envoi réel). */
import net from "node:net";

export interface CapturedMail {
  from: string;
  to: string[];
  data: string;
}

export async function startTestSmtp(): Promise<{ port: number; mails: CapturedMail[]; close: () => Promise<void> }> {
  const mails: CapturedMail[] = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let inData = false;
    let current: CapturedMail = { from: "", to: [], data: "" };
    const reply = (s: string) => socket.write(`${s}\r\n`);
    reply("220 test-smtp prêt");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let i: number;
      while ((i = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            mails.push(current);
            current = { from: "", to: [], data: "" };
            reply("250 OK message reçu");
          } else current.data += (line.startsWith("..") ? line.slice(1) : line) + "\n";
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO" || cmd === "HELO") reply("250 test-smtp");
        else if (cmd === "MAIL") { current.from = line.slice(10).trim(); reply("250 OK"); }
        else if (cmd === "RCPT") { current.to.push(line.slice(8).trim()); reply("250 OK"); }
        else if (cmd === "DATA") { inData = true; reply("354 Fin par <CRLF>.<CRLF>"); }
        else if (cmd === "QUIT") { reply("221 Au revoir"); socket.end(); }
        else if (cmd === "RSET" || cmd === "NOOP") reply("250 OK");
        else reply("502 Commande non gérée");
      }
    });
    socket.on("error", () => undefined);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as net.AddressInfo).port;
  return { port, mails, close: () => new Promise((r) => server.close(() => r())) };
}

/** Décode le corps quoted-printable d'un message capturé. */
export function decodeQuotedPrintable(s: string): string {
  const bytes = s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  return Buffer.from(bytes, "latin1").toString("utf8");
}
