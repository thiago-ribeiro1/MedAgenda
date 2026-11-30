/**
 * RF04 - Lista de medicos ativos e horarios livres
 * RF05 - A recepcao agenda para qualquer paciente (horario livre ou encaixe)
 * RF06 - O paciente agenda para si pelo portal
 * RN07 - Data e hora futuras; dentro de um bloco da agenda (inicio + duracao <= fim do bloco);
 *        sem sobreposicao, nem parcial, com outra consulta ativa; horario cancelado volta a ficar livre
 * RN08 - O paciente so agenda com pelo menos 2 horas de antecedencia
 * RN09 - No maximo 3 consultas futuras ativas (agendadas ou confirmadas) por paciente
 * RN10 - Retorno gratuito apenas com consulta REALIZADA, com o MESMO medico, nos 30 dias anteriores
 *
 * Tecnicas: analise de valor limite, particao de equivalencia e tabela de decisao.
 */
const { api } = require("../helpers/api");
const { token } = require("../helpers/contas");
const {
  criarMedico, criarPacienteComConta, criarFicha, agendar, levarAteRealizada,
  agendaIntegral, agendaDeUmBloco,
} = require("../helpers/dados");
const { emMinutos, emHoras, emDias, noDia, paraISODia } = require("../helpers/datas");

let admin, secretaria;

beforeAll(async () => {
  [admin, secretaria] = await Promise.all([token("admin"), token("secretaria")]);
});

describe("RF04 - Medicos e horarios livres", () => {
  test("CT-056 a lista de medicos traz apenas medicos ativos", async () => {
    const resp = await api().get("/api/medicos").set("Authorization", `Bearer ${secretaria}`);

    expect(resp.status).toBe(200);
    expect(Array.isArray(resp.body)).toBe(true);
    expect(resp.body.length).toBeGreaterThan(0);
    resp.body.forEach(m => {
      expect(m.crm).toBeTruthy();
      expect(m.duracaoConsulta).toBeGreaterThan(0);
    });
  });

  test("CT-057 medico desativado some da lista", async () => {
    const medico = await criarMedico(admin);
    await api().patch(`/api/usuarios/${medico._id}/ativo`)
      .set("Authorization", `Bearer ${admin}`).send({ ativo: false });

    const resp = await api().get("/api/medicos").set("Authorization", `Bearer ${secretaria}`);
    expect(resp.body.map(m => m._id)).not.toContain(medico._id);
  });

  test("CT-058 os horarios livres respeitam a duracao da consulta", async () => {
    const alvo = emDias(2);
    const medico = await criarMedico(admin, {
      duracao: 30, agenda: agendaDeUmBloco(alvo.getDay(), "08:00", "10:00"),
    });

    const resp = await api().get(`/api/medicos/${medico._id}/horarios?data=${paraISODia(alvo)}`)
      .set("Authorization", `Bearer ${secretaria}`);

    expect(resp.status).toBe(200);
    expect(resp.body.duracao).toBe(30);
    // bloco de 2 horas dividido em consultas de 30 minutos
    expect(resp.body.horarios).toHaveLength(4);
  });

  test("CT-059 data em formato invalido e recusada", async () => {
    const medico = await criarMedico(admin);
    const resp = await api().get(`/api/medicos/${medico._id}/horarios?data=15-11-2026`)
      .set("Authorization", `Bearer ${secretaria}`);

    expect(resp.status).toBe(400);
  });

  test("CT-060 medico inexistente responde 404", async () => {
    const resp = await api().get("/api/medicos/000000000000000000000000/horarios?data=2026-12-01")
      .set("Authorization", `Bearer ${secretaria}`);

    expect(resp.status).toBe(404);
  });

  test("CT-061 dia sem bloco na agenda devolve lista vazia", async () => {
    const alvo = emDias(2);
    const outroDia = emDias(3);
    const medico = await criarMedico(admin, { agenda: agendaDeUmBloco(alvo.getDay(), "08:00", "12:00") });

    const resp = await api().get(`/api/medicos/${medico._id}/horarios?data=${paraISODia(outroDia)}`)
      .set("Authorization", `Bearer ${secretaria}`);

    expect(resp.status).toBe(200);
    expect(resp.body.horarios).toHaveLength(0);
  });
});

describe("RF05 - Agendamento pela recepcao", () => {
  test("CT-062 a recepcao agenda para qualquer paciente em horario livre", async () => {
    const medico = await criarMedico(admin, { valor: 250 });
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: noDia(emDias(1), 10, 0), motivo: "Consulta de rotina",
    });

    expect(resp.status).toBe(201);
    expect(resp.body.status).toBe("AGENDADA");
    expect(resp.body.valor).toBe(250);
  });

  test("CT-063 RN10 - a primeira consulta e cobrada pelo valor do medico", async () => {
    const medico = await criarMedico(admin, { valor: 350 });
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: noDia(emDias(1), 11, 0), tipo: "PRIMEIRA",
    });

    expect(resp.status).toBe(201);
    expect(resp.body.valor).toBe(350);
  });

  test("CT-064 paciente inexistente responde 404", async () => {
    const medico = await criarMedico(admin);
    const resp = await agendar(secretaria, {
      pacienteId: "000000000000000000000000", medicoId: medico._id, inicio: noDia(emDias(1), 9, 0),
    });

    expect(resp.status).toBe(404);
  });

  test("CT-065 medico inexistente responde 404", async () => {
    const ficha = await criarFicha(secretaria);
    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: "000000000000000000000000", inicio: noDia(emDias(1), 9, 0),
    });

    expect(resp.status).toBe(404);
  });

  test("CT-066 data e hora em formato invalido sao recusadas", async () => {
    const medico = await criarMedico(admin);
    const ficha = await criarFicha(secretaria);
    const resp = await agendar(secretaria, { pacienteId: ficha._id, medicoId: medico._id, inicio: "amanha as 9" });

    expect(resp.status).toBe(400);
  });

  test("CT-067 o medico nao agenda consultas", async () => {
    const medico = await criarMedico(admin);
    const ficha = await criarFicha(secretaria);
    const resp = await agendar(medico.token, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: noDia(emDias(1), 9, 0),
    });

    expect(resp.status).toBe(403);
  });
});

describe("RN07 - Regras do horario", () => {
  test("CT-068 consulta em data passada e recusada", async () => {
    const medico = await criarMedico(admin);
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emDias(-1),
    });

    // A RN07 exige data e hora futuras para qualquer perfil.
    expect(resp.status).toBe(422);
  });

  test("CT-069 consulta em dia sem bloco na agenda e recusada", async () => {
    const alvo = emDias(2);
    const outroDia = emDias(3);
    const medico = await criarMedico(admin, { agenda: agendaDeUmBloco(alvo.getDay(), "08:00", "12:00") });
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: noDia(outroDia, 9, 0),
    });

    expect(resp.status).toBe(422);
  });

  test("CT-070 consulta antes do inicio do bloco e recusada", async () => {
    const alvo = emDias(2);
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaDeUmBloco(alvo.getDay(), "08:00", "12:00") });
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: noDia(alvo, 7, 30),
    });

    expect(resp.status).toBe(422);
  });

  describe("Limite do bloco (analise de valor limite)", () => {
    test("CT-071 consulta que termina exatamente no fim do bloco e aceita", async () => {
      const alvo = emDias(2);
      const medico = await criarMedico(admin, { duracao: 30, agenda: agendaDeUmBloco(alvo.getDay(), "08:00", "09:00") });
      const ficha = await criarFicha(secretaria);

      const resp = await agendar(secretaria, {
        pacienteId: ficha._id, medicoId: medico._id, inicio: noDia(alvo, 8, 30),
      });

      expect(resp.status).toBe(201);
    });

    test("CT-072 consulta que ultrapassa o fim do bloco e recusada", async () => {
      const alvo = emDias(2);
      const medico = await criarMedico(admin, { duracao: 30, agenda: agendaDeUmBloco(alvo.getDay(), "08:00", "09:00") });
      const ficha = await criarFicha(secretaria);

      const resp = await agendar(secretaria, {
        pacienteId: ficha._id, medicoId: medico._id, inicio: noDia(alvo, 8, 45),
      });

      // 08:45 + 30 min = 09:15, ultrapassa o fim do bloco (RN07).
      expect(resp.status).toBe(422);
    });

    test("CT-073 consulta que comeca exatamente no fim do bloco e recusada", async () => {
      const alvo = emDias(2);
      const medico = await criarMedico(admin, { duracao: 30, agenda: agendaDeUmBloco(alvo.getDay(), "08:00", "09:00") });
      const ficha = await criarFicha(secretaria);

      const resp = await agendar(secretaria, {
        pacienteId: ficha._id, medicoId: medico._id, inicio: noDia(alvo, 9, 0),
      });

      expect(resp.status).toBe(422);
    });
  });

  describe("Sobreposicao", () => {
    test("CT-074 segunda consulta no mesmo horario e recusada", async () => {
      const medico = await criarMedico(admin, { duracao: 30 });
      const inicio = noDia(emDias(1), 14, 0);
      const fichaA = await criarFicha(secretaria);
      const fichaB = await criarFicha(secretaria);

      const primeira = await agendar(secretaria, { pacienteId: fichaA._id, medicoId: medico._id, inicio });
      expect(primeira.status).toBe(201);

      const segunda = await agendar(secretaria, { pacienteId: fichaB._id, medicoId: medico._id, inicio });
      expect(segunda.status).toBe(409);
    });

    test("CT-075 sobreposicao parcial a frente e recusada", async () => {
      const medico = await criarMedico(admin, { duracao: 60 });
      const base = noDia(emDias(1), 10, 0);
      const fichaA = await criarFicha(secretaria);
      const fichaB = await criarFicha(secretaria);

      await agendar(secretaria, { pacienteId: fichaA._id, medicoId: medico._id, inicio: base });
      const sobreposta = await agendar(secretaria, {
        pacienteId: fichaB._id, medicoId: medico._id, inicio: new Date(base.getTime() + 30 * 60 * 1000),
      });

      // 10:30 cai dentro da consulta das 10:00 as 11:00 (RN07: nem parcialmente).
      expect(sobreposta.status).toBe(409);
    });

    test("CT-076 sobreposicao parcial atras e recusada", async () => {
      const medico = await criarMedico(admin, { duracao: 60 });
      const base = noDia(emDias(1), 16, 0);
      const fichaA = await criarFicha(secretaria);
      const fichaB = await criarFicha(secretaria);

      await agendar(secretaria, { pacienteId: fichaA._id, medicoId: medico._id, inicio: base });
      const sobreposta = await agendar(secretaria, {
        pacienteId: fichaB._id, medicoId: medico._id, inicio: new Date(base.getTime() - 30 * 60 * 1000),
      });

      // 15:30 as 16:30 invade a consulta das 16:00 (RN07).
      expect(sobreposta.status).toBe(409);
    });

    test("CT-077 consulta encostada no fim da anterior e aceita", async () => {
      const medico = await criarMedico(admin, { duracao: 30 });
      const base = noDia(emDias(1), 9, 0);
      const fichaA = await criarFicha(secretaria);
      const fichaB = await criarFicha(secretaria);

      await agendar(secretaria, { pacienteId: fichaA._id, medicoId: medico._id, inicio: base });
      const seguinte = await agendar(secretaria, {
        pacienteId: fichaB._id, medicoId: medico._id, inicio: new Date(base.getTime() + 30 * 60 * 1000),
      });

      expect(seguinte.status).toBe(201);
    });

    test("CT-078 horario de consulta cancelada volta a ficar livre", async () => {
      const medico = await criarMedico(admin, { duracao: 30 });
      const inicio = noDia(emDias(1), 15, 0);
      const fichaA = await criarFicha(secretaria);
      const fichaB = await criarFicha(secretaria);

      const primeira = await agendar(secretaria, { pacienteId: fichaA._id, medicoId: medico._id, inicio });
      await api().patch(`/api/consultas/${primeira.body._id}/cancelar`)
        .set("Authorization", `Bearer ${secretaria}`).send({ motivo: "Paciente desistiu" });

      const segunda = await agendar(secretaria, { pacienteId: fichaB._id, medicoId: medico._id, inicio });
      expect(segunda.status).toBe(201);
    });
  });
});

describe("RN08 - Antecedencia minima do paciente (analise de valor limite)", () => {
  test("CT-079 paciente agendando com 1h59 de antecedencia e recusado", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const p = await criarPacienteComConta(admin);

    const resp = await agendar(p.token, { medicoId: medico._id, inicio: emMinutos(119) });

    expect(resp.status).toBe(422);
  });

  test("CT-080 paciente agendando com 2h01 de antecedencia e aceito", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const p = await criarPacienteComConta(admin);

    const resp = await agendar(p.token, { medicoId: medico._id, inicio: emMinutos(121) });

    expect(resp.status).toBe(201);
  });

  test("CT-081 paciente agendando daqui a 10 minutos e recusado", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const p = await criarPacienteComConta(admin);

    const resp = await agendar(p.token, { medicoId: medico._id, inicio: emMinutos(10) });

    expect(resp.status).toBe(422);
  });

  test("CT-082 a recepcao nao tem a restricao de 2 horas", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emMinutos(30),
    });

    expect(resp.status).toBe(201);
  });

  test("CT-083 o paciente so agenda para si, ignorando outro pacienteId enviado", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const p = await criarPacienteComConta(admin);
    const outra = await criarFicha(admin);

    const resp = await agendar(p.token, {
      pacienteId: outra._id, medicoId: medico._id, inicio: emHoras(5),
    });

    expect(resp.status).toBe(201);
    expect(String(resp.body.paciente._id || resp.body.paciente)).toBe(String(p.ficha._id));
  });
});

describe("RN09 - Limite de consultas futuras ativas (analise de valor limite)", () => {
  test("CT-084 a quarta consulta futura e recusada", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const p = await criarPacienteComConta(admin);
    const base = emDias(1);

    for (const hora of [8, 9, 10]) {
      const r = await agendar(secretaria, {
        pacienteId: p.ficha._id, medicoId: medico._id, inicio: noDia(base, hora, 0),
      });
      expect(r.status).toBe(201);
    }

    const quarta = await agendar(secretaria, {
      pacienteId: p.ficha._id, medicoId: medico._id, inicio: noDia(base, 11, 0),
    });
    expect(quarta.status).toBe(422);
  });

  test("CT-085 consultas confirmadas tambem contam no limite", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const p = await criarPacienteComConta(admin);
    const base = emDias(2);
    const ids = [];

    for (const hora of [8, 9, 10]) {
      const r = await agendar(secretaria, {
        pacienteId: p.ficha._id, medicoId: medico._id, inicio: noDia(base, hora, 0),
      });
      ids.push(r.body._id);
    }
    for (const id of ids) {
      await api().patch(`/api/consultas/${id}/confirmar`).set("Authorization", `Bearer ${secretaria}`);
    }

    const quarta = await agendar(secretaria, {
      pacienteId: p.ficha._id, medicoId: medico._id, inicio: noDia(base, 11, 0),
    });

    // A RN09 conta agendadas E confirmadas.
    expect(quarta.status).toBe(422);
  });

  test("CT-086 consulta cancelada libera vaga no limite", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const p = await criarPacienteComConta(admin);
    const base = emDias(3);
    const ids = [];

    for (const hora of [8, 9, 10]) {
      const r = await agendar(secretaria, {
        pacienteId: p.ficha._id, medicoId: medico._id, inicio: noDia(base, hora, 0),
      });
      ids.push(r.body._id);
    }
    await api().patch(`/api/consultas/${ids[0]}/cancelar`)
      .set("Authorization", `Bearer ${secretaria}`).send({ motivo: "Remarcação" });

    const nova = await agendar(secretaria, {
      pacienteId: p.ficha._id, medicoId: medico._id, inicio: noDia(base, 11, 0),
    });
    expect(nova.status).toBe(201);
  });
});

describe("RN10 - Retorno gratuito (tabela de decisao)", () => {
  test("CT-087 retorno sem consulta anterior e recusado", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emHoras(26), tipo: "RETORNO",
    });

    expect(resp.status).toBe(422);
  });

  test("CT-088 retorno apos consulta realizada com o mesmo medico e gratuito", async () => {
    const medico = await criarMedico(admin, { duracao: 30, valor: 300, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);

    const realizada = await levarAteRealizada({
      tokenSecretaria: secretaria, medico, pacienteId: ficha._id, inicio: emMinutos(5),
    });
    expect(realizada.status).toBe(200);

    const retorno = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emHoras(26), tipo: "RETORNO",
    });

    expect(retorno.status).toBe(201);
    expect(retorno.body.valor).toBe(0);
  });

  test("CT-089 retorno com outro medico e recusado", async () => {
    const medicoA = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const medicoB = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);

    await levarAteRealizada({ tokenSecretaria: secretaria, medico: medicoA, pacienteId: ficha._id, inicio: emMinutos(5) });

    const retorno = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medicoB._id, inicio: emHoras(26), tipo: "RETORNO",
    });

    expect(retorno.status).toBe(422);
  });

  test("CT-090 retorno com consulta anterior apenas agendada e recusado", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);

    const anterior = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emHoras(4),
    });
    expect(anterior.status).toBe(201);

    const retorno = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emHoras(26), tipo: "RETORNO",
    });

    // A RN10 exige consulta REALIZADA, nao apenas agendada.
    expect(retorno.status).toBe(422);
  });

  test("CT-091 tipo de consulta fora da lista e recusado", async () => {
    const medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const ficha = await criarFicha(secretaria);

    const resp = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emHoras(5), tipo: "URGENCIA",
    });

    expect(resp.status).toBe(400);
  });
});
