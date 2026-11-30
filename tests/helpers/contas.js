const { api } = require("./api");

/** Contas criadas pelo seed (ver guia de execucao, secao 6). */
const CONTAS = {
  admin:       { email: "admin@medagenda.dev",          senha: "Admin@2026" },
  secretaria:  { email: "joana.lima@medagenda.dev",     senha: "Secretaria@2026" },
  secDesativada: { email: "pedro.santos@medagenda.dev", senha: "Secretaria@2026" },
  medicoHelena:  { email: "helena.costa@medagenda.dev", senha: "Medico@2026" },
  medicoRicardo: { email: "ricardo.alves@medagenda.dev", senha: "Medico@2026" },
  medicoMarina:  { email: "marina.duarte@medagenda.dev", senha: "Medico@2026" },
  pacienteAna:    { email: "ana.souza@email.dev",       senha: "Paciente@2026" },
  pacienteCarlos: { email: "carlos.lima@email.dev",     senha: "Paciente@2026" },
};

const cache = new Map();

/** Faz login e devolve a resposta completa (para testes que avaliam o proprio login). */
async function login(email, senha) {
  return api().post("/api/auth/login").send({ email, senha });
}

/** Devolve o token de uma conta do seed, reaproveitando o login dentro da mesma rodada. */
async function token(apelido) {
  if (cache.has(apelido)) return cache.get(apelido);
  const conta = CONTAS[apelido];
  if (!conta) throw new Error(`Conta desconhecida: ${apelido}`);
  const resp = await login(conta.email, conta.senha);
  if (resp.status !== 200) {
    throw new Error(`Falha ao autenticar ${conta.email}: ${resp.status} ${JSON.stringify(resp.body)}`);
  }
  cache.set(apelido, resp.body.token);
  return resp.body.token;
}

/** Le o payload do JWT sem precisar do segredo (o token e entregue ao cliente). */
function payloadDoToken(jwt) {
  const base64 = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(Buffer.from(base64, "base64").toString("utf8"));
}

module.exports = { CONTAS, login, token, payloadDoToken };
