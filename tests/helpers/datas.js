/**
 * Varias regras do MedAgenda dependem de data e hora (RN07, RN08, RN09, RN10, RN11, RN12).
 * Nenhum caso de teste usa data literal: tudo e calculado a partir do momento da execucao,
 * para que a suite funcione em qualquer dia da semana (orientacao 8 do enunciado).
 */

const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

const agora = () => new Date();
const emMinutos = n => new Date(Date.now() + n * MINUTO);
const emHoras = n => new Date(Date.now() + n * HORA);
const emDias = n => new Date(Date.now() + n * DIA);

/** Mesma data, em outra hora do dia (hora local, que e a do container: America/Sao_Paulo). */
function noDia(data, hora, minuto = 0) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate(), hora, minuto, 0, 0);
}

/** "AAAA-MM-DD" da data, no fuso local. */
function paraISODia(data) {
  const p = n => String(n).padStart(2, "0");
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}`;
}

/** "HH:MM" da data, no fuso local. */
function paraHHMM(data) {
  const p = n => String(n).padStart(2, "0");
  return `${p(data.getHours())}:${p(data.getMinutes())}`;
}

/** Data futura, no dia da semana pedido, as hora:minuto informados. */
function proximoDiaDaSemana(diaSemana, hora = 9, minuto = 0) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  while (d.getDay() !== diaSemana) d.setDate(d.getDate() + 1);
  return noDia(d, hora, minuto);
}

module.exports = {
  MINUTO, HORA, DIA,
  agora, emMinutos, emHoras, emDias,
  noDia, paraISODia, paraHHMM, proximoDiaDaSemana,
};
