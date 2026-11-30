/**
 * Matriz de perfis e permissoes (secao 3.1)
 * RNF02 - Seguranca e privacidade: o prontuario so e visivel aos perfis da matriz;
 *         um paciente nao acessa dados de outro paciente
 *
 * Tecnica: tabela de decisao (perfil x acao), verificada diretamente na API.
 * A especificacao determina que a API recuse qualquer acao fora da matriz,
 * mesmo quando chamada sem passar pela interface.
 */
const { api } = require("../helpers/api");
const { token } = require("../helpers/contas");
const {
  criarMedico, criarFicha, criarPacienteComConta, agendar, levarAteRealizada, agendaIntegral,
} = require("../helpers/dados");
const { emMinutos, emHoras } = require("../helpers/datas");

let perfis;
const auth = t => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  const [admin, secretaria, medico, paciente] = await Promise.all([
    token("admin"), token("secretaria"), token("medicoHelena"), token("pacienteAna"),
  ]);
  perfis = { ADMIN: admin, SECRETARIA: secretaria, MEDICO: medico, PACIENTE: paciente };
});

/** Linhas da matriz 3.1 que podem ser verificadas sem depender de um recurso especifico. */
const ACOES = [
  { acao: "Listar contas de acesso",      metodo: "get",  rota: "/api/usuarios",     permitidos: ["ADMIN"] },
  { acao: "Listar fichas de pacientes",   metodo: "get",  rota: "/api/pacientes",    permitidos: ["ADMIN", "SECRETARIA", "MEDICO"] },
  { acao: "Listar medicos ativos",        metodo: "get",  rota: "/api/medicos",      permitidos: ["ADMIN", "SECRETARIA", "MEDICO", "PACIENTE"] },
  { acao: "Ver a propria ficha",          metodo: "get",  rota: "/api/pacientes/eu", permitidos: ["PACIENTE"] },
  { acao: "Ver o proprio perfil",         metodo: "get",  rota: "/api/perfil",       permitidos: ["ADMIN", "SECRETARIA", "MEDICO", "PACIENTE"] },
];

describe("Matriz 3.1 - Acesso por perfil", () => {
  ACOES.forEach(({ acao, metodo, rota, permitidos }) => {
    Object.keys({ ADMIN: 1, SECRETARIA: 1, MEDICO: 1, PACIENTE: 1 }).forEach(perfil => {
      const deveAceitar = permitidos.includes(perfil);
      test(`CT-118 ${acao} - ${perfil} ${deveAceitar ? "pode" : "nao pode"}`, async () => {
        const resp = await api()[metodo](rota).set(auth(perfis[perfil]));

        if (deveAceitar) {
          expect(resp.status).toBeLessThan(400);
        } else {
          expect(resp.status).toBe(403);
        }
      });
    });
  });
});

describe("Matriz 3.1 - Acoes sobre a consulta", () => {
  let admin, secretaria, medico, ficha, consultaId;

  beforeAll(async () => {
    admin = perfis.ADMIN;
    secretaria = perfis.SECRETARIA;
    medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    ficha = await criarFicha(secretaria);
  });

  beforeEach(async () => {
    const criada = await agendar(secretaria, {
      pacienteId: ficha._id, medicoId: medico._id, inicio: emHoras(30 + Math.random() * 100),
    });
    consultaId = criada.body._id;
  });

  test("CT-119 o medico nao confirma consultas", async () => {
    const resp = await api().patch(`/api/consultas/${consultaId}/confirmar`).set(auth(medico.token));
    expect(resp.status).toBe(403);
  });

  test("CT-120 o paciente nao confirma consultas", async () => {
    const resp = await api().patch(`/api/consultas/${consultaId}/confirmar`).set(auth(perfis.PACIENTE));
    expect(resp.status).toBe(403);
  });

  test("CT-121 o medico nao registra falta", async () => {
    const resp = await api().patch(`/api/consultas/${consultaId}/falta`).set(auth(medico.token));
    expect(resp.status).toBe(403);
  });

  test("CT-122 o paciente nao registra falta", async () => {
    const resp = await api().patch(`/api/consultas/${consultaId}/falta`).set(auth(perfis.PACIENTE));
    expect(resp.status).toBe(403);
  });

  test("CT-123 a recepcao nao inicia atendimento", async () => {
    const resp = await api().patch(`/api/consultas/${consultaId}/iniciar`).set(auth(secretaria));
    expect(resp.status).toBe(403);
  });

  test("CT-124 a recepcao nao finaliza atendimento", async () => {
    const resp = await api().patch(`/api/consultas/${consultaId}/finalizar`).set(auth(secretaria));
    expect(resp.status).toBe(403);
  });

  test("CT-125 o administrador nao inicia atendimento", async () => {
    const resp = await api().patch(`/api/consultas/${consultaId}/iniciar`).set(auth(admin));
    // Pela matriz 3.1, iniciar e finalizar atendimento e exclusivo do medico da consulta.
    expect(resp.status).toBe(403);
  });
});

describe("RNF02 - Isolamento entre pacientes", () => {
  let admin, secretaria, medico, pacienteA, pacienteB, consultaDeA;

  beforeAll(async () => {
    admin = perfis.ADMIN;
    secretaria = perfis.SECRETARIA;
    medico = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    pacienteA = await criarPacienteComConta(admin);
    pacienteB = await criarPacienteComConta(admin);
    const criada = await agendar(secretaria, {
      pacienteId: pacienteA.ficha._id, medicoId: medico._id, inicio: emHoras(50),
    });
    consultaDeA = criada.body._id;
  });

  test("CT-126 o paciente ve apenas as proprias consultas", async () => {
    const resp = await api().get("/api/consultas").set(auth(pacienteB.token));

    expect(resp.status).toBe(200);
    resp.body.forEach(c => {
      expect(String(c.paciente._id || c.paciente)).toBe(String(pacienteB.ficha._id));
    });
  });

  test("CT-127 o paciente nao ve consultas de outro informando pacienteId na consulta da URL", async () => {
    const resp = await api().get(`/api/consultas?pacienteId=${pacienteA.ficha._id}`).set(auth(pacienteB.token));

    // A API deve recusar ou ignorar o filtro, nunca devolver dados de outro paciente (RNF02).
    const idsDeOutro = (resp.body || []).filter(
      c => String(c.paciente._id || c.paciente) === String(pacienteA.ficha._id)
    );
    expect(idsDeOutro).toHaveLength(0);
  });

  test("CT-128 o paciente nao abre a consulta de outro paciente", async () => {
    const resp = await api().get(`/api/consultas/${consultaDeA}`).set(auth(pacienteB.token));

    expect(resp.status).toBe(403);
  });

  test("CT-129 o medico ve apenas as proprias consultas", async () => {
    const resp = await api().get("/api/consultas").set(auth(medico.token));

    expect(resp.status).toBe(200);
    resp.body.forEach(c => {
      expect(String(c.medico._id || c.medico)).toBe(String(medico._id));
    });
  });

  test("CT-130 o medico nao ve a agenda de outro medico pelo filtro da URL", async () => {
    const outroMedico = await criarMedico(admin, { agenda: agendaIntegral() });
    const resp = await api().get(`/api/consultas?medicoId=${outroMedico._id}`).set(auth(medico.token));

    const deOutro = (resp.body || []).filter(c => String(c.medico._id || c.medico) === String(outroMedico._id));
    expect(deOutro).toHaveLength(0);
  });

  test("CT-131 a recepcao nao ve o prontuario da consulta", async () => {
    const ficha = await criarFicha(secretaria);
    const medicoDoCaso = await criarMedico(admin, { duracao: 30, agenda: agendaIntegral() });
    const { id } = await levarAteRealizada({
      tokenSecretaria: secretaria, medico: medicoDoCaso, pacienteId: ficha._id, inicio: emMinutos(5),
      prontuario: { diagnostico: "Dado clínico sensível" },
    });

    const resp = await api().get(`/api/consultas/${id}`).set(auth(secretaria));

    // A matriz 3.1 nao da a secretaria acesso ao prontuario.
    expect(resp.body.prontuario == null || resp.body.prontuario.diagnostico === undefined).toBe(true);
  });

  test("CT-132 consulta inexistente responde 404", async () => {
    const resp = await api().get("/api/consultas/000000000000000000000000").set(auth(secretaria));

    expect(resp.status).toBe(404);
  });
});
