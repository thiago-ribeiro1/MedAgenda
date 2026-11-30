/**
 * RF01 - Entrada e saida do sistema
 * RN02 - E-mail unico, sem diferenciar maiusculas de minusculas
 * RN04 - Conta desativada nao consegue entrar
 * RNF02 - Senha nunca retornada; token de sessao expira em 8 horas
 *
 * Tecnica: particao de equivalencia (credenciais validas / invalidas) e suposicao de erro.
 */
const { api } = require("../helpers/api");
const { CONTAS, login, payloadDoToken } = require("../helpers/contas");

describe("RF01 - Autenticacao", () => {
  describe("Cenarios positivos", () => {
    test.each([
      ["administrador", "admin", "ADMIN"],
      ["secretaria", "secretaria", "SECRETARIA"],
      ["medico", "medicoHelena", "MEDICO"],
      ["paciente", "pacienteAna", "PACIENTE"],
    ])("CT-001 %s entra com credenciais validas", async (_rotulo, apelido, perfilEsperado) => {
      const { email, senha } = CONTAS[apelido];
      const resp = await login(email, senha);

      expect(resp.status).toBe(200);
      expect(typeof resp.body.token).toBe("string");
      expect(resp.body.usuario.perfil).toBe(perfilEsperado);
    });

    test("CT-002 RN02 - e-mail em maiusculas autentica a mesma conta", async () => {
      const { email, senha } = CONTAS.secretaria;
      const resp = await login(email.toUpperCase(), senha);

      expect(resp.status).toBe(200);
      expect(resp.body.usuario.email).toBe(email);
    });

    test("CT-003 RN02 - e-mail com espacos nas pontas autentica normalmente", async () => {
      const { email, senha } = CONTAS.pacienteAna;
      const resp = await login(`  ${email}  `, senha);

      expect(resp.status).toBe(200);
    });
  });

  describe("Cenarios negativos", () => {
    test("CT-004 senha incorreta e recusada", async () => {
      const resp = await login(CONTAS.admin.email, "SenhaErrada@2026");

      expect(resp.status).toBe(401);
      expect(resp.body.erro).toBeTruthy();
    });

    test("CT-005 e-mail inexistente e recusado", async () => {
      const resp = await login("ninguem@medagenda.dev", "Qualquer@2026");

      expect(resp.status).toBe(401);
    });

    test("CT-006 login sem corpo e recusado", async () => {
      const resp = await api().post("/api/auth/login").send({});

      expect(resp.status).toBe(400);
      expect(resp.body.erro).toBeTruthy();
    });

    test("CT-007 RNF02 - a mensagem nao diz se o erro foi no e-mail ou na senha", async () => {
      const comSenhaErrada = await login(CONTAS.admin.email, "SenhaErrada@2026");
      const comEmailErrado = await login("ninguem@medagenda.dev", CONTAS.admin.senha);

      expect(comSenhaErrada.body.erro).toBe(comEmailErrado.body.erro);
    });

    test("CT-008 RN04 - conta desativada nao consegue entrar", async () => {
      const { email, senha } = CONTAS.secDesativada;
      const resp = await login(email, senha);

      // A especificacao exige que a conta desativada seja recusada.
      expect(resp.status).not.toBe(200);
      expect(resp.body.token).toBeUndefined();
    });
  });

  describe("RNF02 - Seguranca da sessao", () => {
    test("CT-009 a senha nunca volta na resposta do login", async () => {
      const resp = await login(CONTAS.admin.email, CONTAS.admin.senha);
      const corpo = JSON.stringify(resp.body);

      expect(resp.body.usuario.senhaHash).toBeUndefined();
      expect(corpo).not.toMatch(/senhaHash/i);
      expect(corpo).not.toContain(CONTAS.admin.senha);
    });

    test("CT-010 o token de sessao expira em 8 horas", async () => {
      const resp = await login(CONTAS.admin.email, CONTAS.admin.senha);
      const { iat, exp } = payloadDoToken(resp.body.token);

      expect(exp - iat).toBe(8 * 60 * 60);
    });

    test("CT-011 rota protegida sem token responde 401", async () => {
      const resp = await api().get("/api/medicos");

      expect(resp.status).toBe(401);
      expect(resp.body.erro).toBeTruthy();
    });

    test("CT-012 token invalido responde 401", async () => {
      const resp = await api().get("/api/medicos").set("Authorization", "Bearer token.invalido.aqui");

      expect(resp.status).toBe(401);
    });

    test("CT-013 cabecalho fora do padrao Bearer responde 401", async () => {
      const resp = await api().get("/api/medicos").set("Authorization", "Basic YWJjOjEyMw==");

      expect(resp.status).toBe(401);
    });
  });
});
