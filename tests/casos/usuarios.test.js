/**
 * RF02 - O administrador cria, edita, ativa e desativa contas e redefine senhas
 * RN01 - Somente o administrador cria contas; ficha de paciente tem no maximo uma conta
 * RN02 - E-mail unico, sem diferenciar maiusculas de minusculas
 * RN03 - Senha com no minimo 8 caracteres, com maiuscula, minuscula e numero
 * RN04 - O administrador nao pode desativar a propria conta
 * RN06 - CRM no formato CRM/UF 12345; duracao de 15, 20, 30, 40 ou 60 minutos
 *
 * Tecnicas: particao de equivalencia, analise de valor limite e tabela de decisao (perfil x acao).
 */
const { api } = require("../helpers/api");
const { token, payloadDoToken } = require("../helpers/contas");
const { criarFicha, criarPacienteComConta, sufixo, agendaIntegral, SENHA_PADRAO } = require("../helpers/dados");

let admin, secretaria, medico, paciente;

beforeAll(async () => {
  [admin, secretaria, medico, paciente] = await Promise.all([
    token("admin"), token("secretaria"), token("medicoHelena"), token("pacienteAna"),
  ]);
});

const novaConta = (extra = {}) => {
  const s = sufixo();
  return {
    nome: `Conta Teste ${s}`,
    email: `conta.${s}@medagenda.dev`,
    senha: SENHA_PADRAO,
    perfil: "SECRETARIA",
    telefone: "(83) 98888-1111",
    ...extra,
  };
};

describe("RF02 - Contas de acesso", () => {
  describe("Cenarios positivos", () => {
    test("CT-014 administrador cria conta de secretaria", async () => {
      const corpo = novaConta();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(corpo);

      expect(resp.status).toBe(201);
      expect(resp.body.perfil).toBe("SECRETARIA");
      expect(resp.body.ativo).toBe(true);
      expect(resp.body.senhaHash).toBeUndefined();
    });

    test("CT-015 RN06 - administrador cria conta de medico com CRM e agenda validos", async () => {
      const s = sufixo();
      const corpo = novaConta({
        perfil: "MEDICO", email: `medico.${s}@medagenda.dev`,
        crm: `CRM/PB ${s.slice(-5)}`, especialidade: "Dermatologia",
        valorConsulta: 300, duracaoConsulta: 30, agenda: agendaIntegral(),
      });
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(corpo);

      expect(resp.status).toBe(201);
      expect(resp.body.crm).toBe(corpo.crm);
      expect(resp.body.duracaoConsulta).toBe(30);
    });

    test("CT-016 RN01 - conta de paciente e vinculada a uma ficha", async () => {
      const ficha = await criarFicha(admin);
      const s = sufixo();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ perfil: "PACIENTE", email: `pac.${s}@email.dev`, pacienteId: ficha._id })
      );

      expect(resp.status).toBe(201);
      expect(String(resp.body.paciente)).toBe(String(ficha._id));
    });

    test("CT-017 administrador desativa e reativa uma conta", async () => {
      const criada = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(novaConta());
      const id = criada.body._id;

      const desativa = await api().patch(`/api/usuarios/${id}/ativo`).set("Authorization", `Bearer ${admin}`).send({ ativo: false });
      expect(desativa.status).toBe(200);
      expect(desativa.body.ativo).toBe(false);

      const reativa = await api().patch(`/api/usuarios/${id}/ativo`).set("Authorization", `Bearer ${admin}`).send({ ativo: true });
      expect(reativa.body.ativo).toBe(true);
    });

    test("CT-018 administrador redefine a senha de uma conta", async () => {
      const corpo = novaConta();
      const criada = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(corpo);

      const redefine = await api().post(`/api/usuarios/${criada.body._id}/senha`)
        .set("Authorization", `Bearer ${admin}`).send({ novaSenha: "Redefinida@2026" });
      expect(redefine.status).toBe(204);

      const entra = await api().post("/api/auth/login").send({ email: corpo.email, senha: "Redefinida@2026" });
      expect(entra.status).toBe(200);
    });

    test("CT-019 administrador edita o nome de uma conta", async () => {
      const criada = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(novaConta());
      const resp = await api().put(`/api/usuarios/${criada.body._id}`)
        .set("Authorization", `Bearer ${admin}`).send({ nome: "Nome Alterado Pelo Admin" });

      expect(resp.status).toBe(200);
      expect(resp.body.nome).toBe("Nome Alterado Pelo Admin");
    });
  });

  describe("RN01 - Somente o administrador cria contas", () => {
    test.each([
      ["secretaria", () => secretaria],
      ["medico", () => medico],
      ["paciente", () => paciente],
    ])("CT-020 %s nao cria conta de acesso", async (_rotulo, obterToken) => {
      const resp = await api().post("/api/usuarios")
        .set("Authorization", `Bearer ${obterToken()}`).send(novaConta({ perfil: "PACIENTE" }));

      expect(resp.status).toBe(403);
    });

    test("CT-021 secretaria nao cria conta de paciente", async () => {
      const ficha = await criarFicha(secretaria);
      const s = sufixo();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${secretaria}`).send(
        novaConta({ perfil: "PACIENTE", email: `pac.${s}@email.dev`, pacienteId: ficha._id })
      );

      // A matriz 3.1 e a RN01 atribuem a criacao de contas apenas ao administrador.
      expect(resp.status).toBe(403);
    });

    test("CT-022 nao e possivel criar outro administrador", async () => {
      const resp = await api().post("/api/usuarios")
        .set("Authorization", `Bearer ${admin}`).send(novaConta({ perfil: "ADMIN" }));

      expect(resp.status).toBe(400);
    });

    test("CT-023 uma ficha de paciente nao aceita uma segunda conta", async () => {
      const { ficha } = await criarPacienteComConta(admin);
      const s = sufixo();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ perfil: "PACIENTE", email: `outra.${s}@email.dev`, pacienteId: ficha._id })
      );

      expect(resp.status).toBe(409);
    });

    test("CT-024 conta de paciente sem ficha vinculada e recusada", async () => {
      const s = sufixo();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ perfil: "PACIENTE", email: `pac.${s}@email.dev` })
      );

      expect(resp.status).toBe(400);
    });
  });

  describe("RN02 - E-mail unico, sem diferenciar maiusculas", () => {
    test("CT-025 e-mail repetido e recusado", async () => {
      const corpo = novaConta();
      await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(corpo);
      const repetido = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ email: corpo.email })
      );

      expect(repetido.status).toBe(409);
    });

    test("CT-026 e-mail repetido com outra caixa tambem e recusado", async () => {
      const corpo = novaConta();
      await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(corpo);
      const repetido = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ email: corpo.email.toUpperCase() })
      );

      expect(repetido.status).toBe(409);
    });
  });

  describe("RN03 - Forca da senha (analise de valor limite)", () => {
    test.each([
      ["7 caracteres, logo abaixo do minimo", "Abc123d"],
      ["sem letra maiuscula", "abcdefg1"],
      ["sem letra minuscula", "ABCDEFG1"],
      ["sem numero", "AbcdefgH"],
      ["vazia", ""],
    ])("CT-027 senha invalida: %s", async (_rotulo, senha) => {
      const resp = await api().post("/api/usuarios")
        .set("Authorization", `Bearer ${admin}`).send(novaConta({ senha }));

      expect(resp.status).toBe(400);
    });

    test("CT-028 senha com exatamente 8 caracteres validos e aceita", async () => {
      const resp = await api().post("/api/usuarios")
        .set("Authorization", `Bearer ${admin}`).send(novaConta({ senha: "Abcdef1g" }));

      expect(resp.status).toBe(201);
    });

    test("CT-029 a regra de senha vale tambem na redefinicao pelo administrador", async () => {
      const criada = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(novaConta());
      const resp = await api().post(`/api/usuarios/${criada.body._id}/senha`)
        .set("Authorization", `Bearer ${admin}`).send({ novaSenha: "fraca" });

      expect(resp.status).toBe(400);
    });
  });

  describe("RN04 - Desativacao de contas", () => {
    test("CT-030 o administrador nao pode desativar a propria conta", async () => {
      const { sub } = payloadDoToken(admin);
      const resp = await api().patch(`/api/usuarios/${sub}/ativo`)
        .set("Authorization", `Bearer ${admin}`).send({ ativo: false });

      expect(resp.status).toBe(422);
    });

    test("CT-031 conta desativada agora nao entra mais no sistema", async () => {
      const corpo = novaConta();
      const criada = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(corpo);

      const antes = await api().post("/api/auth/login").send({ email: corpo.email, senha: corpo.senha });
      expect(antes.status).toBe(200);

      await api().patch(`/api/usuarios/${criada.body._id}/ativo`)
        .set("Authorization", `Bearer ${admin}`).send({ ativo: false });

      const depois = await api().post("/api/auth/login").send({ email: corpo.email, senha: corpo.senha });
      expect(depois.status).not.toBe(200);
    });
  });

  describe("RN06 - Dados do medico (particao de equivalencia e valor limite)", () => {
    test.each([
      ["CRM sem a UF", "CRM 12345"],
      ["CRM com UF minuscula", "CRM/pb 12345"],
      ["CRM sem o prefixo", "PB 12345"],
    ])("CT-032 CRM invalido: %s", async (_rotulo, crm) => {
      const s = sufixo();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ perfil: "MEDICO", email: `m.${s}@medagenda.dev`, crm, especialidade: "Clínica Geral",
          valorConsulta: 200, duracaoConsulta: 30, agenda: agendaIntegral() })
      );

      expect(resp.status).toBe(400);
    });

    test.each([
      ["25 minutos, fora da lista", 25],
      ["0 minuto", 0],
      ["61 minutos, logo acima do maior valor", 61],
    ])("CT-033 duracao de consulta invalida: %s", async (_rotulo, duracaoConsulta) => {
      const s = sufixo();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ perfil: "MEDICO", email: `m.${s}@medagenda.dev`, crm: `CRM/PB ${s.slice(-5)}`,
          especialidade: "Clínica Geral", valorConsulta: 200, duracaoConsulta, agenda: agendaIntegral() })
      );

      expect(resp.status).toBe(400);
    });

    test("CT-034 valor de consulta igual a zero e recusado", async () => {
      const s = sufixo();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ perfil: "MEDICO", email: `m.${s}@medagenda.dev`, crm: `CRM/PB ${s.slice(-5)}`,
          especialidade: "Clínica Geral", valorConsulta: 0, duracaoConsulta: 30, agenda: agendaIntegral() })
      );

      expect(resp.status).toBe(400);
    });

    test("CT-035 medico sem nenhum bloco de agenda e recusado", async () => {
      const s = sufixo();
      const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${admin}`).send(
        novaConta({ perfil: "MEDICO", email: `m.${s}@medagenda.dev`, crm: `CRM/PB ${s.slice(-5)}`,
          especialidade: "Clínica Geral", valorConsulta: 200, duracaoConsulta: 30, agenda: [] })
      );

      expect(resp.status).toBe(400);
    });
  });
});
