/** Geracao e validacao de CPF para os casos da RN05. */

function digitoVerificador(base) {
  const peso = base.length + 1;
  const soma = base.split("").reduce((acc, d, i) => acc + Number(d) * (peso - i), 0);
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
}

/** CPF com digitos verificadores corretos, em numeros aleatorios. */
function cpfValido() {
  let base = "";
  for (let i = 0; i < 9; i++) base += Math.floor(Math.random() * 10);
  // evita sequencias repetidas, que sao invalidas na regra oficial
  if (/^(\d)\1{8}$/.test(base)) base = "123456789";
  const d1 = digitoVerificador(base);
  const d2 = digitoVerificador(base + d1);
  return `${base}${d1}${d2}`;
}

/** CPF com 11 digitos e digitos verificadores errados (classe invalida da RN05). */
function cpfDigitoErrado() {
  const certo = cpfValido();
  const ultimo = (Number(certo[10]) + 1) % 10;
  return certo.slice(0, 10) + ultimo;
}

module.exports = { cpfValido, cpfDigitoErrado, digitoVerificador };
