import assert from "node:assert/strict";
import test from "node:test";

import { CATALOGO_IA } from "@/lib/ia/provedores/catalogo";
import { erroHttp, mensagemDoProvedor } from "@/lib/ia/provedores/tipos";

const GEMINI_404 = JSON.stringify({
  error: {
    code: 404,
    message:
      "This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features and improvements.",
    status: "NOT_FOUND",
  },
});

const GEMINI_429 = JSON.stringify({
  error: {
    code: 429,
    message: "You exceeded your current quota, please check your plan and billing details.",
    status: "RESOURCE_EXHAUSTED",
  },
});

test("404 do Gemini mostra o motivo real do provedor", () => {
  const e = erroHttp("GOOGLE", 404, GEMINI_404, "AIza-chave");
  assert.equal(e.tipo, "modelo_inexistente");
  assert.match(e.message, /esse modelo não existe/);
  assert.match(e.message, /404: This model models\/gemini-2\.5-flash is no longer available/);
  assert.match(e.message, /gemini-3\.5-flash-lite/);
});

test("429 do Gemini é limite, mesmo citando billing/quota", () => {
  const e = erroHttp("GOOGLE", 429, GEMINI_429, "AIza-chave");
  assert.equal(e.tipo, "limite");
  assert.match(e.message, /limite de uso/);
  assert.match(e.message, /429: You exceeded your current quota/);
});

test("429 da OpenAI com insufficient_quota continua sem_credito", () => {
  const corpo = JSON.stringify({ error: { message: "You exceeded your current quota, please check your plan and billing details.", type: "insufficient_quota" } });
  assert.equal(erroHttp("OPENAI", 429, corpo, "sk-teste").tipo, "sem_credito");
});

test("a chave do cliente nunca aparece na mensagem", () => {
  const chave = "sk-proj-segredo-123456";
  const corpo = JSON.stringify({ error: { message: `Incorrect API key provided: ${chave}.`, type: "invalid_request_error" } });
  const e = erroHttp("OPENAI", 401, corpo, chave);
  assert.equal(e.tipo, "chave_invalida");
  assert.doesNotMatch(e.message, /segredo-123456/);
  assert.match(e.message, /\[chave\]/);
});

test("detalhe do provedor é cortado em 240 caracteres", () => {
  const corpo = JSON.stringify({ error: { message: "x".repeat(1000) } });
  const e = erroHttp("ANTHROPIC", 400, corpo, "sk-ant-teste");
  assert.equal(e.tipo, "outro");
  assert.ok(e.message.length < 400, `mensagem longa demais: ${e.message.length}`);
  assert.match(e.message, /…\)$/, "sem sinal de corte");
});

test("corpo HTML não vira mensagem ao dono", () => {
  const e = erroHttp("OPENAI", 503, "<!doctype html><html><body>Service Unavailable</body></html>", "sk-teste");
  assert.equal(e.tipo, "indisponivel");
  assert.equal(e.message, "OpenAI (ChatGPT): o provedor está fora do ar agora. Tente de novo daqui a pouco.");
});

test("mensagemDoProvedor lê o formato da Anthropic", () => {
  const corpo = JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "max_tokens: must be greater than 0" } });
  assert.equal(mensagemDoProvedor(corpo), "max_tokens: must be greater than 0");
});

test("Gemini começa no modelo que a conta nova enxerga", () => {
  assert.equal(CATALOGO_IA.GOOGLE.modeloPadrao, "gemini-3.5-flash-lite");
  assert.ok(CATALOGO_IA.GOOGLE.modelos.includes("gemini-3.5-flash-lite"));
});
