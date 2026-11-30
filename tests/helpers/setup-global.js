const { api, BASE_URL } = require("./api");

/**
 * Criterio de entrada da rodada: a API precisa estar no ar antes de qualquer teste.
 * Falha cedo e com mensagem clara em vez de deixar 80 testes quebrarem por timeout.
 */
module.exports = async () => {
  try {
    const resp = await api().get("/api/saude");
    if (resp.status !== 200 || resp.body.status !== "ok") {
      throw new Error(`/api/saude respondeu ${resp.status}`);
    }
  } catch (e) {
    throw new Error(
      `\n\nA API do MedAgenda nao respondeu em ${BASE_URL}.\n` +
      `Suba o sistema antes de rodar os testes:\n\n` +
      `   docker compose up --build -d\n` +
      `   docker compose exec api npm run seed\n\n` +
      `Detalhe: ${e.message}\n`
    );
  }
};
