/**
 * RF07 - A recepcao confirma consultas e registra faltas; recepcao e paciente cancelam com motivo
 * RF08 - O medico inicia o atendimento, registra o prontuario e finaliza
 * RN11 - Ciclo de vida: Agendada -> Confirmada -> Em atendimento (so no dia) -> Realizada (exige diagnostico);
 *        Realizada, Cancelada e Faltou sao estados finais
 * RN12 - O paciente cancela a propria consulta ate 24 horas antes
 * RN13 - Prontuario registrado apenas pelo medico da consulta, durante o atendimento; atestado de 0 a 15 dias
 *
 * Tecnicas: transicao de estados e analise de valor limite.
 */
const { api } = require("../helpers/api");
const { token } = require("../helpers/contas");
const {
  criarMedico, criarFicha, criarPacienteComConta, agendar, levarAteRealizada, agendaIntegral,
} = require("../helpers/dados");
const { emMinutos, emHoras, emDias, noDia } = require("../helpers/datas");

let admin, secretaria;
const auth = t => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  [admin, secretaria] = await Promise.all([token("admin"), token("secretaria")]);
});

/** Monta medico + ficha + consulta agendada, pronta para os testes de transicao. */
async function cenario({ duracao = 30, inicio = emHoras(30) } = {}) {
  const medico = await criarMedico(admin, { duracao, agenda: agendaIntegral() });
  const ficha = await criarFicha(secretaria);
  const criada = await agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio });
  return { medico, ficha, consulta: criada.body, id: criada.body._id };
}

describe("RN11 - Transicoes validas do ciclo de vida", () => {
  test("CT-092 a recepcao confirma uma consulta agendada", async () => {
    const { id } = await cenario();
    const resp = await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));

    expect(resp.status).toBe(200);
    expect(resp.body.status).toBe("CONFIRMADA");
  });

  test("CT-093 o medico inicia o atendimento no dia da consulta", async () => {
    const { id, medico } = await cenario({ inicio: emMinutos(20) });
    await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));

    const resp = await api().patch(`/api/consultas/${id}/iniciar`).set(auth(medico.token));

    expect(resp.status).toBe(200);
    expect(resp.body.status).toBe("EM_ATENDIMENTO");
  });

  test("CT-094 fluxo completo ate Realizada", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);

    const resultado = await levarAteRealizada({
      tokenSecretaria: secretaria, medico, pacienteId: ficha._id, inicio: emMinutos(10),
    });

    expect(resultado.status).toBe(200);
    expect(resultado.corpo.status).toBe("REALIZADA");
  });

  test("CT-095 a recepcao cancela informando o motivo", async () => {
    const { id } = await cenario();
    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(secretaria)).send({ motivo: "Médico de licença" });

    expect(resp.status).toBe(200);
    expect(resp.body.status).toBe("CANCELADA");
    expect(resp.body.motivoCancelamento).toBe("Médico de licença");
  });

  test("CT-096 consulta confirmada tambem pode ser cancelada", async () => {
    const { id } = await cenario();
    await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));

    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(secretaria)).send({ motivo: "Paciente remarcou" });

    expect(resp.status).toBe(200);
    expect(resp.body.status).toBe("CANCELADA");
  });
});

describe("RN11 - Transicoes invalidas", () => {
  test("CT-097 consulta agendada nao pode ser iniciada sem confirmacao", async () => {
    const { id, medico } = await cenario({ inicio: emMinutos(20) });
    const resp = await api().patch(`/api/consultas/${id}/iniciar`).set(auth(medico.token));

    expect(resp.status).toBe(422);
  });

  test("CT-098 consulta ja confirmada nao pode ser confirmada de novo", async () => {
    const { id } = await cenario();
    await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));

    const resp = await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));
    expect(resp.status).toBe(422);
  });

  test("CT-099 atendimento nao pode ser iniciado fora do dia da consulta", async () => {
    const { id, medico } = await cenario({ inicio: noDia(emDias(3), 10, 0) });
    await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));

    const resp = await api().patch(`/api/consultas/${id}/iniciar`).set(auth(medico.token));

    // A RN11 permite iniciar o atendimento somente no dia da consulta.
    expect(resp.status).toBe(422);
  });

  test("CT-100 atendimento sem diagnostico nao pode ser finalizado", async () => {
    const { id, medico } = await cenario({ inicio: emMinutos(15) });
    await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));
    await api().patch(`/api/consultas/${id}/iniciar`).set(auth(medico.token));
    await api().put(`/api/consultas/${id}/prontuario`).set(auth(medico.token))
      .send({ queixa: "Dor", anamnese: "Sem febre", diagnostico: "", conduta: "Repouso" });

    const resp = await api().patch(`/api/consultas/${id}/finalizar`).set(auth(medico.token));
    expect(resp.status).toBe(422);
  });

  test("CT-101 falta nao pode ser registrada antes do horario da consulta", async () => {
    const { id } = await cenario({ inicio: emHoras(30) });
    const resp = await api().patch(`/api/consultas/${id}/falta`).set(auth(secretaria));

    expect(resp.status).toBe(422);
  });
});

describe("RN11 - Estados finais nao mudam", () => {
  test("CT-102 consulta realizada nao pode ser cancelada", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const { id } = await levarAteRealizada({
      tokenSecretaria: secretaria, medico, pacienteId: ficha._id, inicio: emMinutos(10),
    });

    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(secretaria)).send({ motivo: "Engano" });

    // Realizada e estado final (RN11).
    expect(resp.status).toBe(422);
  });

  test("CT-103 consulta cancelada nao pode ser cancelada de novo", async () => {
    const { id } = await cenario();
    await api().patch(`/api/consultas/${id}/cancelar`).set(auth(secretaria)).send({ motivo: "Primeiro cancelamento" });

    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(secretaria)).send({ motivo: "Segundo cancelamento" });

    // Cancelada e estado final (RN11).
    expect(resp.status).toBe(422);
  });

  test("CT-104 consulta cancelada nao pode ser confirmada", async () => {
    const { id } = await cenario();
    await api().patch(`/api/consultas/${id}/cancelar`).set(auth(secretaria)).send({ motivo: "Desistência" });

    const resp = await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));
    expect(resp.status).toBe(422);
  });

  test("CT-105 consulta realizada nao pode receber falta", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const { id } = await levarAteRealizada({
      tokenSecretaria: secretaria, medico, pacienteId: ficha._id, inicio: emMinutos(10),
    });

    const resp = await api().patch(`/api/consultas/${id}/falta`).set(auth(secretaria));
    expect(resp.status).toBe(422);
  });

  test("CT-106 consulta realizada nao volta para em atendimento", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const { id } = await levarAteRealizada({
      tokenSecretaria: secretaria, medico, pacienteId: ficha._id, inicio: emMinutos(10),
    });

    const resp = await api().patch(`/api/consultas/${id}/iniciar`).set(auth(medico.token));
    expect(resp.status).toBe(422);
  });
});

describe("RN12 - Cancelamento pelo paciente (analise de valor limite)", () => {
  async function consultaDoPaciente(horasAFrente) {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const p = await criarPacienteComConta(admin);
    const criada = await agendar(secretaria, {
      pacienteId: p.ficha._id, medicoId: medico._id, inicio: emHoras(horasAFrente),
    });
    return { id: criada.body._id, paciente: p };
  }

  test("CT-107 paciente cancela com 25 horas de antecedencia", async () => {
    const { id, paciente } = await consultaDoPaciente(25);
    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(paciente.token)).send({ motivo: "Imprevisto" });

    expect(resp.status).toBe(200);
    expect(resp.body.status).toBe("CANCELADA");
  });

  test("CT-108 paciente nao cancela com 23 horas de antecedencia", async () => {
    const { id, paciente } = await consultaDoPaciente(23);
    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(paciente.token)).send({ motivo: "Imprevisto" });

    // A RN12 permite o cancelamento pelo paciente apenas ate 24 horas antes.
    expect(resp.status).toBe(422);
  });

  test("CT-109 paciente nao cancela com 13 horas de antecedencia", async () => {
    const { id, paciente } = await consultaDoPaciente(13);
    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(paciente.token)).send({ motivo: "Imprevisto" });

    expect(resp.status).toBe(422);
  });

  test("CT-110 a recepcao cancela mesmo faltando poucas horas", async () => {
    const { id } = await consultaDoPaciente(3);
    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(secretaria)).send({ motivo: "Paciente ligou" });

    expect(resp.status).toBe(200);
  });

  test("CT-111 paciente nao cancela consulta de outro paciente", async () => {
    const { id } = await consultaDoPaciente(40);
    const outro = await criarPacienteComConta(admin);

    const resp = await api().patch(`/api/consultas/${id}/cancelar`)
      .set(auth(outro.token)).send({ motivo: "Não é minha" });

    expect(resp.status).toBe(403);
  });
});

describe("RN13 - Prontuario", () => {
  async function emAtendimento() {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);
    const criada = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emMinutos(15),
    });
    const id = criada.body._id;
    await api().patch(`/api/consultas/${id}/confirmar`).set(auth(secretaria));
    await api().patch(`/api/consultas/${id}/iniciar`).set(auth(medico.token));
    return { id, medico, ficha };
  }

  test("CT-112 o medico da consulta registra o prontuario", async () => {
    const { id, medico } = await emAtendimento();
    const resp = await api().put(`/api/consultas/${id}/prontuario`).set(auth(medico.token)).send({
      queixa: "Dor de garganta há dois dias",
      anamnese: "Febre baixa, sem tosse",
      diagnostico: "Faringite viral",
      conduta: "Hidratação e repouso",
      prescricao: [{ medicamento: "Paracetamol 750mg", posologia: "1 comprimido a cada 8 horas por 3 dias" }],
      atestadoDias: 2,
    });

    expect(resp.status).toBe(200);
    expect(resp.body.prontuario.diagnostico).toBe("Faringite viral");
    expect(resp.body.prontuario.prescricao).toHaveLength(1);
  });

  test("CT-113 outro medico nao registra o prontuario da consulta", async () => {
    const { id } = await emAtendimento();
    const outroMedico = await criarMedico(admin, { agenda: agendaIntegral() });

    const resp = await api().put(`/api/consultas/${id}/prontuario`).set(auth(outroMedico.token)).send({
      queixa: "Qualquer", anamnese: "Qualquer", diagnostico: "Diagnóstico indevido", conduta: "Nenhuma",
    });

    // A RN13 restringe o registro ao medico da consulta.
    expect(resp.status).toBe(403);
  });

  test("CT-114 a recepcao nao registra prontuario", async () => {
    const { id } = await emAtendimento();
    const resp = await api().put(`/api/consultas/${id}/prontuario`).set(auth(secretaria))
      .send({ diagnostico: "Tentativa indevida" });

    expect(resp.status).toBe(403);
  });

  test("CT-115 prontuario fora do atendimento e recusado", async () => {
    const { id, medico } = await cenario({ inicio: emHoras(30) });
    const resp = await api().put(`/api/consultas/${id}/prontuario`).set(auth(medico.token))
      .send({ diagnostico: "Fora do atendimento" });

    expect(resp.status).toBe(422);
  });

  describe("Dias de atestado (analise de valor limite)", () => {
    test.each([
      ["-1 dia, logo abaixo do minimo", -1, 400],
      ["0 dia, no minimo", 0, 200],
      ["15 dias, no maximo", 15, 200],
      ["16 dias, logo acima do maximo", 16, 400],
    ])("CT-116 atestado com %s", async (_rotulo, atestadoDias, esperado) => {
      const { id, medico } = await emAtendimento();
      const resp = await api().put(`/api/consultas/${id}/prontuario`).set(auth(medico.token)).send({
        queixa: "Dor", anamnese: "Sem febre", diagnostico: "Lombalgia", conduta: "Repouso", atestadoDias,
      });

      expect(resp.status).toBe(esperado);
    });

    test("CT-117 dias de atestado fracionado e recusado", async () => {
      const { id, medico } = await emAtendimento();
      const resp = await api().put(`/api/consultas/${id}/prontuario`).set(auth(medico.token)).send({
        queixa: "Dor", anamnese: "Sem febre", diagnostico: "Lombalgia", conduta: "Repouso", atestadoDias: 2.5,
      });

      expect(resp.status).toBe(400);
    });
  });
});
