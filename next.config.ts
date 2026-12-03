import type { NextConfig } from "next";

/**
 * O site roda em https? O APP_URL (o endereço público salvo nas Configurações
 * ou no .env) responde isso; na Vercel, sempre. Em http local, HSTS e
 * upgrade-insecure-requests não entram: só atrapalhariam o desenvolvimento.
 */
const enderecoPublico = (process.env.APP_URL ?? "").trim();
const emHttps = enderecoPublico.startsWith("https://") || Boolean(process.env.VERCEL);
const desenvolvimento = process.env.NODE_ENV !== "production";

/**
 * CSP sem nonce: o Next manda o bootstrap do React inline, então script-src
 * precisa de 'unsafe-inline'. Ainda assim vale a pena: fecha object/embed,
 * limita de onde vêm scripts, imagens, mídia e iframes, e proíbe o site de ser
 * embutido em outro domínio. Um nonce por requisição (proxy.ts) é o próximo
 * passo, quando as páginas passarem a ser todas dinâmicas.
 */
const csp = [
  "default-src 'self'",
  // O React/Next injeta o bootstrap inline; em dev, o Turbopack usa eval.
  `script-src 'self' 'unsafe-inline'${desenvolvimento ? " 'unsafe-eval'" : ""}`,
  // Estilos inline do React/motion e do sonner (toasts).
  "style-src 'self' 'unsafe-inline'",
  // Miniaturas dos posts vêm dos CDNs das redes; marca, avatar e slides são nossos.
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  // O navegador não chama API externa nenhuma: tudo passa pelo servidor.
  `connect-src 'self'${desenvolvimento ? " ws: wss:" : ""}`,
  // Vídeo do YouTube aparece embutido na tela do post; o Vimeo, nos guias.
  "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Equivale ao X-Frame-Options SAMEORIGIN, para quem já entende CSP.
  "frame-ancestors 'self'",
  ...(emHttps ? ["upgrade-insecure-requests"] : []),
].join("; ");

const cabecalhosDeSeguranca = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // HSTS só quando o site já é servido em https: em http o navegador ignora,
  // e anunciar cedo demais trava domínios que ainda não têm certificado.
  ...(emHttps ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const config: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3", "pg", "sharp"],
  // Fotos da marca e da biblioteca sobem por Server Action.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  poweredByHeader: false,
  // As skills são lidas do disco em tempo de execução: vão junto no deploy (Vercel).
  outputFileTracingIncludes: { "/**": ["./skills/**/*"] },
  // Permite rodar uma segunda cópia (testes) sem brigar com a pasta .next da principal.
  distDir: process.env.CENTRAL_DIST || ".next",
  // Cabeçalhos de segurança em toda resposta (páginas, rotas e arquivos).
  async headers() {
    return [{ source: "/:path*", headers: cabecalhosDeSeguranca }];
  },
};

export default config;
