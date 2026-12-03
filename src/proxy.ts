import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Caminho com % mal formado (%zz, %E0%A4%A) não é falha do servidor: não existe.
 * Antes de a rota rodar, o Next decodifica cada parâmetro dinâmico para casar o
 * caminho (api/uploads/[...path], central/editor/[id]…) e estoura URIError: a
 * resposta saía 500, sem os cabeçalhos de segurança. Aqui o pedido é barrado
 * antes, com o mesmo 404 de um caminho que não existe.
 */
export function proxy(request: NextRequest) {
  try {
    decodeURIComponent(request.nextUrl.pathname);
    return NextResponse.next();
  } catch {
    return new NextResponse("Não encontrado", { status: 404 });
  }
}
