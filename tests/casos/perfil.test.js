/**
 * RF14 - O usuario consulta e altera os proprios dados e a propria senha em Meu perfil
 * RN03 - Senha com no minimo 8 caracteres, com maiuscula, minuscula e numero;
 *        a troca pelo proprio usuario exige a senha atual correta
 * Matriz 3.1 - Alterar valor da consulta, duracao, agenda e CRM do medico e exclusivo do administrador
 *
 * Tecnicas: particao de equivalencia e analise de valor limite.
 */
const { api } = require("../helpers/api");
const { token } = require("../helpers/contas");
const { criarMedico, criarPacienteComConta, agendaIntegral, SENHA_PADRAO } = require("../helpers/dados");

let admin;
const auth = t => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  admin = await token("admin");
});

describe("RF14 - Meu perfil", () => {
  test("CT-133 o usuario ve os proprios dados sem a senha", async () => {
    const p = await criarPacienteComConta(admin);
    const resp = await api().get("/api/perfil").set(auth(p.token));

    expect(resp.status).toBe(200);
    expect(resp.body.email).toBe(p.email);
    expect(resp.body.senhaHash).toBeUndefined();
    expect(JSON.stringify(resp.body)).not.toContain(SENHA_PADRAO);
  });

  test("CT-134 o usuario altera o proprio nome e telefone", async () => {
    const p = await criarPacienteComConta(admin);
    const resp = await api().put("/api/perfil").set(auth(p.token))
      .send({ nome: "Nome Atualizado", telefone: "(83) 98777-6666" });

    expect(resp.status).toBe(200);
    expect(resp.body.nome).toBe("Nome Atualizado");
    expect(resp.body.telefone).toBe("(83) 98777-6666");
  });

  test.each([
    ["nome com 2 caracteres", { nome: "Ab" }],
    ["telefone sem DDD", { telefone: "99999-9999" }],
    ["telefone com letras", { telefone: "(83) 9ABCD-9999" }],
  ])("CT-135 alteracao invalida: %s", async (_rotulo, corpo) => {
    const p = await criarPacienteComConta(admin);
    const resp = await api().put("/api/perfil").set(auth(p.token)).send(corpo);

    expect(resp.status).toBe(400);
  });

  test("CT-136 o medico nao altera o proprio valor de consulta", async () => {
    const medico = await criarMedico(admin, { valor: 200, agenda: agendaIntegral() });
    await api().put("/api/perfil").set(auth(medico.token)).send({ valorConsulta: 1 });

    const depois = await api().get("/api/perfil").set(auth(medico.token));

    // Pela matriz 3.1, so o administrador altera o valor da consulta do medico.
    expect(depois.body.valorConsulta).toBe(200);
  });

  test("CT-137 o usuario nao altera o proprio perfil de acesso", async () => {
    const p = await criarPacienteComConta(admin);
    await api().put("/api/perfil").set(auth(p.token)).send({ perfil: "ADMIN" });

    const depois = await api().get("/api/perfil").set(auth(p.token));
    expect(depois.body.perfil).toBe("PACIENTE");
  });
});

describe("RN03 - Troca de senha pelo proprio usuario", () => {
  test("CT-138 troca com a senha atual correta", async () => {
    const p = await criarPacienteComConta(admin);
    const resp = await api().put("/api/perfil/senha").set(auth(p.token))
      .send({ senhaAtual: p.senha, novaSenha: "NovaSenha@2026" });

    expect(resp.status).toBe(204);

    const entra = await api().post("/api/auth/login").send({ email: p.email, senha: "NovaSenha@2026" });
    expect(entra.status).toBe(200);
  });

  test("CT-139 troca com a senha atual errada e recusada", async () => {
    const p = await criarPacienteComConta(admin);
    const resp = await api().put("/api/perfil/senha").set(auth(p.token))
      .send({ senhaAtual: "SenhaErrada@2026", novaSenha: "NovaSenha@2026" });

    expect(resp.status).toBe(400);
  });

  test("CT-140 troca sem informar a senha atual e recusada", async () => {
    const p = await criarPacienteComConta(admin);
    const resp = await api().put("/api/perfil/senha").set(auth(p.token)).send({ novaSenha: "NovaSenha@2026" });

    expect(resp.status).toBe(400);
  });

  test.each([
    ["7 caracteres, logo abaixo do minimo", "Abc123d"],
    ["sem maiuscula", "novasenha1"],
    ["sem minuscula", "NOVASENHA1"],
    ["sem numero", "NovaSenhaX"],
  ])("CT-141 nova senha fraca: %s", async (_rotulo, novaSenha) => {
    const p = await criarPacienteComConta(admin);
    const resp = await api().put("/api/perfil/senha").set(auth(p.token))
      .send({ senhaAtual: p.senha, novaSenha });

    // A RN03 vale tambem na troca de senha pelo proprio usuario.
    expect(resp.status).toBe(400);
  });

  test("CT-142 apos a troca, a senha antiga deixa de valer", async () => {
    const p = await criarPacienteComConta(admin);
    await api().put("/api/perfil/senha").set(auth(p.token))
      .send({ senhaAtual: p.senha, novaSenha: "OutraSenha@2026" });

    const comAntiga = await api().post("/api/auth/login").send({ email: p.email, senha: p.senha });
    expect(comAntiga.status).toBe(401);
  });
});
