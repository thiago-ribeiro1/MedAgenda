/**
 * Fabricas de massa de teste.
 * Cada caso de teste cria o que precisa e nao depende da ordem de execucao
 * nem de dados deixados por outro caso (orientacao 8 do enunciado).
 */
const { api } = require("./api");
const { cpfValido } = require("./cpf");
const { noDia } = require("./datas");

const SENHA_PADRAO = "Teste@2026";
let contador = 0;
const sufixo = () => `${Date.now()}${++contador}`.slice(-9);

/** Agenda que cobre a semana inteira: isola a regra em teste da restricao de agenda (RN07). */
const agendaIntegral = () =>
  [0, 1, 2, 3, 4, 5, 6].map(d => ({ diaSemana: d, inicio: "00:00", fim: "23:59" }));

/** Agenda com um unico bloco, para os casos de limite de bloco da RN07. */
const agendaDeUmBloco = (diaSemana, inicio, fim) => [{ diaSemana, inicio, fim }];

async function criarMedico(tokenAdmin, { duracao = 30, valor = 200, agenda = agendaIntegral(), nome } = {}) {
  const s = sufixo();
  const corpo = {
    nome: nome || `Dr. Teste ${s}`,
    email: `medico.${s}@medagenda.dev`,
    senha: SENHA_PADRAO,
    perfil: "MEDICO",
    telefone: "(83) 98888-0000",
    crm: `CRM/PB ${s.slice(-5)}`,
    especialidade: "Clínica Geral",
    valorConsulta: valor,
    duracaoConsulta: duracao,
    agenda,
  };
  const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${tokenAdmin}`).send(corpo);
  if (resp.status !== 201) throw new Error(`Falha ao criar medico de teste: ${resp.status} ${JSON.stringify(resp.body)}`);
  const login = await api().post("/api/auth/login").send({ email: corpo.email, senha: SENHA_PADRAO });
  return { ...resp.body, email: corpo.email, senha: SENHA_PADRAO, token: login.body.token };
}

async function criarFicha(token, dados = {}) {
  const s = sufixo();
  const corpo = {
    nome: dados.nome || `Paciente Teste ${s}`,
    cpf: dados.cpf || cpfValido(),
    dataNascimento: dados.dataNascimento || "1990-01-15",
    sexo: dados.sexo || "OUTRO",
    telefone: dados.telefone || "(83) 99900-0000",
    convenio: dados.convenio || "Particular",
    ...dados,
  };
  const resp = await api().post("/api/pacientes").set("Authorization", `Bearer ${token}`).send(corpo);
  if (resp.status !== 201) throw new Error(`Falha ao criar ficha de teste: ${resp.status} ${JSON.stringify(resp.body)}`);
  return resp.body;
}

/** Ficha + conta de acesso + token do paciente. Paciente novo nao tem consultas futuras (RN09). */
async function criarPacienteComConta(tokenAdmin, dados = {}) {
  const ficha = await criarFicha(tokenAdmin, dados);
  const s = sufixo();
  const email = `paciente.${s}@email.dev`;
  const resp = await api().post("/api/usuarios").set("Authorization", `Bearer ${tokenAdmin}`).send({
    nome: ficha.nome, email, senha: SENHA_PADRAO, perfil: "PACIENTE",
    telefone: "(83) 99900-0000", pacienteId: ficha._id,
  });
  if (resp.status !== 201) throw new Error(`Falha ao criar conta de paciente: ${resp.status} ${JSON.stringify(resp.body)}`);
  const login = await api().post("/api/auth/login").send({ email, senha: SENHA_PADRAO });
  return { ficha, conta: resp.body, email, senha: SENHA_PADRAO, token: login.body.token };
}

function agendar(token, { pacienteId, medicoId, inicio, tipo, motivo } = {}) {
  const corpo = { medicoId, inicio: inicio instanceof Date ? inicio.toISOString() : inicio };
  if (pacienteId) corpo.pacienteId = pacienteId;
  if (tipo) corpo.tipo = tipo;
  if (motivo) corpo.motivo = motivo;
  return api().post("/api/consultas").set("Authorization", `Bearer ${token}`).send(corpo);
}

/**
 * Percorre o ciclo de vida ate REALIZADA (RN11):
 * agendada -> confirmada -> em atendimento -> prontuario com diagnostico -> realizada.
 */
async function levarAteRealizada({ tokenSecretaria, medico, pacienteId, inicio, prontuario = {} }) {
  const criada = await agendar(tokenSecretaria, { pacienteId, medicoId: medico._id, inicio });
  if (criada.status !== 201) throw new Error(`Falha ao agendar: ${criada.status} ${JSON.stringify(criada.body)}`);
  const id = criada.body._id;
  const auth = t => ({ Authorization: `Bearer ${t}` });

  await api().patch(`/api/consultas/${id}/confirmar`).set(auth(tokenSecretaria));
  await api().patch(`/api/consultas/${id}/iniciar`).set(auth(medico.token));
  await api().put(`/api/consultas/${id}/prontuario`).set(auth(medico.token)).send({
    queixa: "Dor de cabeça há três dias",
    anamnese: "Sem febre, sem outros sintomas",
    diagnostico: prontuario.diagnostico || "Cefaleia tensional",
    conduta: "Repouso e hidratação",
    prescricao: prontuario.prescricao || [],
    atestadoDias: prontuario.atestadoDias || 0,
  });
  const fim = await api().patch(`/api/consultas/${id}/finalizar`).set(auth(medico.token));
  return { id, status: fim.status, corpo: fim.body };
}

module.exports = {
  SENHA_PADRAO, sufixo, agendaIntegral, agendaDeUmBloco,
  criarMedico, criarFicha, criarPacienteComConta, agendar, levarAteRealizada, noDia,
};
