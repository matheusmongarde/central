/**
 * Tipos e erro comum dos provedores de IA.
 *
 * A chave do cliente nunca entra em mensagem de erro: o texto devolvido pelo
 * provedor passa por `mascarar` antes de aparecer em qualquer lugar.
 */
import { CATALOGO_IA, type ProvedorIA } from "@/lib/ia/provedores/catalogo";

export type ImagemModelo = { base64: string; mediaType: string };

export type MensagemModelo = { papel: "usuario" | "assistente"; texto: string };

export type PedidoModelo = {
  provedor: ProvedorIA;
  chave: string;
  modelo: string;
  sistema: string;
  mensagens: MensagemModelo[];
  /** Vão junto da última mensagem do usuário. */
  imagens?: ImagemModelo[];
  maxTokens?: number;
  timeoutMs?: number;
  /** Anthropic: liga o raciocínio adaptativo (só modelos que aceitam). */
  pensar?: boolean;
};

export type RespostaModelo = {
  texto: string;
  tokensEntrada: number;
  tokensSaida: number;
  /** Parou no limite de tokens. */
  cortada: boolean;
};

export type TipoErroProvedor =
  | "chave_invalida"
  | "sem_credito"
  | "modelo_inexistente"
  | "limite"
  | "timeout"
  | "indisponivel"
  | "recusa"
  | "sem_imagem"
  | "outro";

const TEXTO_ERRO: Record<TipoErroProvedor, string> = {
  chave_invalida: "a chave não foi aceita. Confira se copiou a chave inteira e se ela está ativa.",
  sem_credito: "a conta está sem crédito. Adicione saldo no site do provedor.",
  modelo_inexistente: "esse modelo não existe ou a sua conta não tem acesso a ele.",
  limite: "limite de uso atingido agora. Espere um pouco e tente de novo.",
  timeout: "o provedor demorou demais para responder.",
  indisponivel: "o provedor está fora do ar agora. Tente de novo daqui a pouco.",
  recusa: "o modelo se recusou a responder esse pedido.",
  sem_imagem: "esse modelo não lê fotos. Escolha outro provedor para esta função.",
  outro: "o provedor devolveu um erro.",
};

export class ErroProvedor extends Error {
  readonly tipo: TipoErroProvedor;
  readonly provedor: ProvedorIA;
  readonly status: number | null;

  constructor(provedor: ProvedorIA, tipo: TipoErroProvedor, status: number | null = null, detalhe?: string) {
    const base = `${CATALOGO_IA[provedor].nome}: ${TEXTO_ERRO[tipo]}`;
    super(detalhe ? `${base} (${detalhe})` : base);
    this.name = "ErroProvedor";
    this.tipo = tipo;
    this.provedor = provedor;
    this.status = status;
  }
}

const PADRAO_CHAVE = /(sk-ant-[\w-]+|sk-[\w-]{4,}|xai-[\w-]{4,}|AIza[\w-]{10,}|Bearer\s+\S+)/g;

/** Tira a chave (e qualquer coisa com cara de chave) de um texto. */
export function mascarar(texto: string, chave: string): string {
  let t = texto;
  if (chave) t = t.split(chave).join("[chave]");
  return t.replace(PADRAO_CHAVE, "[chave]");
}

/** Quanto do texto do provedor cabe na mensagem mostrada ao dono. */
const MAX_DETALHE = 240;

const CAMPOS_MENSAGEM = ["message", "detail", "error_description", "msg"];

/** Acha a mensagem dentro do JSON de erro (OpenAI, Gemini, Anthropic, OpenRouter...). */
function acharMensagem(valor: unknown, profundidade = 0): string {
  if (!valor || typeof valor !== "object" || profundidade > 3) return "";
  const obj = valor as Record<string, unknown>;
  for (const campo of CAMPOS_MENSAGEM) {
    const v = obj[campo];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  for (const campo of ["error", "errors", "detail"]) {
    const v = obj[campo];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (Array.isArray(v) && v.length) {
      const interna = acharMensagem(v[0], profundidade + 1);
      if (interna) return interna;
    }
    const interna = acharMensagem(v, profundidade + 1);
    if (interna) return interna;
  }
  return "";
}

/**
 * A mensagem real do provedor (não a frase genérica da Central).
 * JSON: tira `error.message`; texto puro: usa o corpo; HTML: ignora.
 */
export function mensagemDoProvedor(corpo: string): string {
  try {
    const mensagem = acharMensagem(JSON.parse(corpo) as unknown);
    if (mensagem) return mensagem;
  } catch {
    // Corpo não é JSON: cai no texto cru abaixo.
  }
  const texto = corpo.trim();
  return texto.startsWith("<") ? "" : texto;
}

/** "(status: mensagem do provedor)", sem a chave e curto; undefined quando não há o que mostrar. */
function detalheDoErro(status: number, corpo: string, chave: string): string | undefined {
  const mensagem = mascarar(mensagemDoProvedor(corpo), chave).replace(/\s+/g, " ").trim();
  if (!mensagem) return undefined;
  const curta = mensagem.length > MAX_DETALHE ? `${mensagem.slice(0, MAX_DETALHE - 1)}…` : mensagem;
  return `${status}: ${curta}`;
}

/** Classifica a resposta de erro HTTP pelo status e pelo texto devolvido. */
export function erroHttp(provedor: ProvedorIA, status: number, corpo: string, chave: string): ErroProvedor {
  const c = corpo.toLowerCase();
  const erro = (tipo: TipoErroProvedor) => new ErroProvedor(provedor, tipo, status, detalheDoErro(status, corpo, chave));

  // Gemini usa 429 para cota, mesmo quando o texto cita "billing"/"plan":
  // é limite de uso, não conta sem crédito.
  if (provedor === "GOOGLE" && status === 429) return erro("limite");
  if (
    status === 402 ||
    /credit balance|insufficient_quota|insufficient balance|exceeded your current quota|billing|no credits|doesn't have any credits|purchase credits/.test(
      c,
    )
  )
    return erro("sem_credito");
  if (
    status === 401 ||
    /api key not valid|api_key_invalid|invalid api key|incorrect api key|invalid x-api-key|invalid_api_key|authentication_error|unauthorized/.test(
      c,
    )
  )
    return erro("chave_invalida");
  if (
    status === 404 ||
    /model_not_found|not_found_error|model not exist|model .*(not found|does not exist)|invalid model|unknown model|no such model/.test(
      c,
    )
  )
    return erro("modelo_inexistente");
  if (status === 403) return erro("chave_invalida");
  if (status === 429) return erro("limite");
  if (status >= 500) return erro("indisponivel");
  return erro("outro");
}

/** fetch com timeout, convertendo falha de rede/timeout em ErroProvedor. */
export async function buscar(
  provedor: ProvedorIA,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const nome = e instanceof Error ? e.name : "";
    if (nome === "TimeoutError" || nome === "AbortError") throw new ErroProvedor(provedor, "timeout");
    throw new ErroProvedor(provedor, "indisponivel");
  }
}
