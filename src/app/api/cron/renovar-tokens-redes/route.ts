/**
 * Rotina diária: renova os tokens longos do Instagram antes de vencer.
 * Segredo só no cabeçalho Authorization: Bearer (nunca na URL, que sobra em log
 * de proxy e de acesso). A comparação é em tempo constante (lib/cripto).
 * Crontab do servidor, 1x por dia:
 *   15 6 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<dominio>/api/cron/renovar-tokens-redes
 */
import { NextResponse } from "next/server";

import { iguais } from "@/lib/cripto";
import { renovarTokensInstagram } from "@/lib/redes/renovar";

function autorizado(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const auth = request.headers.get("authorization");
  const portador = auth?.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
  if (portador && iguais(portador, secret)) return true;

  // @deprecated ?secret= continua aceito só para não derrubar crontab já
  // instalada em quem atualizou. Sai na próxima versão: use o cabeçalho.
  const antigo = new URL(request.url).searchParams.get("secret");
  if (antigo && iguais(antigo, secret)) return true;

  return false;
}

async function executar() {
  const inicio = Date.now();
  const instagram = await renovarTokensInstagram();
  return NextResponse.json({ instagram, timestamp: new Date().toISOString(), ms: Date.now() - inicio });
}

export async function GET(request: Request) {
  if (!autorizado(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return executar();
}

export async function POST(request: Request) {
  if (!autorizado(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return executar();
}
