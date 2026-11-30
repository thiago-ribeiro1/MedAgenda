/**
 * RNF02 - Seguranca e privacidade: mensagens de erro nao expoem detalhes internos
 * RNF06 - Confiabilidade: acoes repetidas nao geram consultas ou operacoes duplicadas
 * RNF07 - Usabilidade: mensagens de erro em portugues, claras e ligadas ao campo ou acao
 * RN19 - Datas e horas no horario de Brasilia; valores em reais com duas casas
 *
 * Tecnica: suposicao de erro.
 */
const { api } = require("../helpers/api");
const { token } = require("../helpers/contas");
const { criarMedico, criarFicha, agendar, agendaIntegral } = require("../helpers/dados");
const { cpfValido } = require("../helpers/cpf");
const { emHoras, noDia, emDias } = require("../helpers/datas");

let admin, secretaria;
const auth = t => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  [admin, secretaria] = await Promise.all([token("admin"), token("secretaria")]);
});

describe("RNF06 - Acoes repetidas nao duplicam registros", () => {
  test("CT-143 duas requisicoes identicas de agendamento criam uma unica consulta", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const inicio = noDia(emDias(1), 13, 0);

    const [a, b] = await Promise.all([
      agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio }),
      agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio }),
    ]);

    const criadas = [a, b].filter(r => r.status === 201);
    expect(criadas).toHaveLength(1);
  });

  test("CT-144 envio repetido em sequencia nao cria a segunda consulta", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const inicio = noDia(emDias(1), 17, 0);

    const primeira = await agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio });
    const segunda = await agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio });

    expect(primeira.status).toBe(201);
    expect(segunda.status).toBe(409);
  });

  test("CT-145 duas fichas com o mesmo CPF nao sao criadas", async () => {
    const cpf = cpfValido();
    const base = { nome: "Paciente Duplicado", cpf, dataNascimento: "1990-05-20", telefone: "(83) 99900-0000" };

    const [a, b] = await Promise.all([
      api().post("/api/pacientes").set(auth(secretaria)).send(base),
      api().post("/api/pacientes").set(auth(secretaria)).send(base),
    ]);

    const criadas = [a, b].filter(r => r.status === 201);
    expect(criadas).toHaveLength(1);
  });

  test("CT-146 confirmar duas vezes nao gera efeito duplicado", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const criada = await agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio: emHoras(40) });

    const [a, b] = await Promise.all([
      api().patch(`/api/consultas/${criada.body._id}/confirmar`).set(auth(secretaria)),
      api().patch(`/api/consultas/${criada.body._id}/confirmar`).set(auth(secretaria)),
    ]);

    const aceitas = [a, b].filter(r => r.status === 200);
    expect(aceitas.length).toBeLessThanOrEqual(1);
  });
});

describe("RNF07 - Mensagens de erro", () => {
  const PALAVRAS_TECNICAS = /(stack|ValidationError|CastError|MongoError|E11000|undefined|null pointer|at Object)/i;

  test("CT-147 erro de validacao traz mensagem em portugues e aponta os campos", async () => {
    const resp = await api().post("/api/pacientes").set(auth(secretaria)).send({ nome: "Ab" });

    expect(resp.status).toBe(400);
    expect(typeof resp.body.erro).toBe("string");
    expect(resp.body.erro.length).toBeGreaterThan(5);
    expect(resp.body.erro).not.toMatch(PALAVRAS_TECNICAS);
    expect(Array.isArray(resp.body.detalhes)).toBe(true);
  });

  test("CT-148 erro de permissao traz mensagem compreensivel", async () => {
    const paciente = await token("pacienteAna");
    const resp = await api().get("/api/usuarios").set(auth(paciente));

    expect(resp.status).toBe(403);
    expect(resp.body.erro).toBeTruthy();
    expect(resp.body.erro).not.toMatch(PALAVRAS_TECNICAS);
  });

  test("CT-149 JSON malformado nao expoe detalhe interno", async () => {
    const resp = await api().post("/api/auth/login")
      .set("Content-Type", "application/json").send("{isso nao e json}");

    expect(resp.status).toBe(400);
    expect(resp.body.erro).toBeTruthy();
    expect(JSON.stringify(resp.body)).not.toMatch(PALAVRAS_TECNICAS);
  });

  test("CT-150 rota inexistente responde 404 sem vazar a estrutura interna", async () => {
    const resp = await api().get("/api/rota-que-nao-existe").set(auth(secretaria));

    expect(resp.status).toBe(404);
    expect(JSON.stringify(resp.body)).not.toMatch(/express|router|node_modules/i);
  });

  test("CT-151 identificador em formato invalido nao devolve erro interno", async () => {
    const resp = await api().get("/api/consultas/isso-nao-e-um-id").set(auth(secretaria));

    expect(resp.status).toBe(404);
    expect(resp.status).not.toBe(500);
  });
});

describe("RN19 - Datas, horas e valores", () => {
  test("CT-152 a consulta volta com o mesmo horario que foi enviado", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const inicio = noDia(emDias(1), 14, 30);

    const resp = await agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio });

    expect(resp.status).toBe(201);
    expect(new Date(resp.body.inicio).getTime()).toBe(inicio.getTime());
  });

  test("CT-153 o fim da consulta respeita a duracao do medico", async () => {
    const medico = await criarMedico(admin, { duracao: 40, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const inicio = noDia(emDias(1), 9, 0);

    const resp = await agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio });
    const minutos = (new Date(resp.body.fim) - new Date(resp.body.inicio)) / 60000;

    expect(minutos).toBe(40);
  });

  test("CT-154 o valor da consulta nao tem mais de duas casas decimais", async () => {
    const medico = await criarMedico(admin, { duracao: 30, valor: 199.9, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio: emHoras(30) });
    const casas = String(resp.body.valor).split(".")[1] || "";

    expect(casas.length).toBeLessThanOrEqual(2);
  });
});

describe("RNF01 - Padrao de respostas da API (verificacao transversal)", () => {
  test("CT-155 a verificacao de saude responde 200 sem exigir token", async () => {
    const resp = await api().get("/api/saude");

    expect(resp.status).toBe(200);
    expect(resp.body.status).toBe("ok");
  });

  test("CT-156 criacao bem-sucedida responde 201", async () => {
    const resp = await api().post("/api/pacientes").set(auth(secretaria)).send({
      nome: "Paciente Status 201", cpf: cpfValido(), dataNascimento: "1990-02-02", telefone: "(83) 99900-0000",
    });

    expect(resp.status).toBe(201);
  });
});
