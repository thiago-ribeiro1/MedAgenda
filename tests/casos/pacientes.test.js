/**
 * RF03 - A recepcao cadastra, busca (por nome ou CPF) e edita fichas de pacientes
 * RN05 - Nome de 3 a 120 caracteres; CPF valido (digitos verificadores) e unico;
 *        data de nascimento obrigatoria e nao posterior a hoje;
 *        telefone no formato (83) 99999-9999; convenio Particular por padrao
 *
 * Tecnicas: particao de equivalencia e analise de valor limite.
 */
const { api } = require("../helpers/api");
const { token } = require("../helpers/contas");
const { cpfValido, cpfDigitoErrado } = require("../helpers/cpf");
const { criarFicha, sufixo } = require("../helpers/dados");

let admin, secretaria, medico, paciente;

beforeAll(async () => {
  [admin, secretaria, medico, paciente] = await Promise.all([
    token("admin"), token("secretaria"), token("medicoHelena"), token("pacienteAna"),
  ]);
});

const novaFicha = (extra = {}) => ({
  nome: `Paciente Teste ${sufixo()}`,
  cpf: cpfValido(),
  dataNascimento: "1990-01-15",
  sexo: "F",
  telefone: "(83) 99900-0000",
  ...extra,
});

describe("RF03 - Fichas de pacientes", () => {
  describe("Cenarios positivos", () => {
    test("CT-036 a recepcao cadastra uma ficha completa", async () => {
      const corpo = novaFicha();
      const resp = await api().post("/api/pacientes").set("Authorization", `Bearer ${secretaria}`).send(corpo);

      expect(resp.status).toBe(201);
      expect(resp.body.nome).toBe(corpo.nome);
      expect(resp.body._id).toBeTruthy();
    });

    test("CT-037 RN05 - convenio assume Particular quando nao informado", async () => {
      const resp = await api().post("/api/pacientes").set("Authorization", `Bearer ${secretaria}`).send(novaFicha());

      expect(resp.status).toBe(201);
      expect(resp.body.convenio).toBe("Particular");
    });

    test("CT-038 a recepcao busca a ficha pelo nome", async () => {
      const ficha = await criarFicha(secretaria);
      const resp = await api().get(`/api/pacientes?busca=${encodeURIComponent(ficha.nome)}`)
        .set("Authorization", `Bearer ${secretaria}`);

      expect(resp.status).toBe(200);
      expect(resp.body.map(p => p._id)).toContain(ficha._id);
    });

    test("CT-039 a recepcao busca a ficha pelo CPF", async () => {
      const cpf = cpfValido();
      const ficha = await criarFicha(secretaria, { cpf });
      const resp = await api().get(`/api/pacientes?busca=${cpf}`).set("Authorization", `Bearer ${secretaria}`);

      expect(resp.status).toBe(200);
      expect(resp.body.map(p => p._id)).toContain(ficha._id);
    });

    test("CT-040 a recepcao edita o telefone da ficha", async () => {
      const ficha = await criarFicha(secretaria);
      const resp = await api().put(`/api/pacientes/${ficha._id}`)
        .set("Authorization", `Bearer ${secretaria}`).send({ telefone: "(83) 98888-7777" });

      expect(resp.status).toBe(200);
      expect(resp.body.telefone).toBe("(83) 98888-7777");
    });
  });

  describe("RN05 - Nome (analise de valor limite)", () => {
    test.each([
      ["2 caracteres, logo abaixo do minimo", "Ab", 400],
      ["3 caracteres, no minimo", "Ana", 201],
      ["120 caracteres, no maximo", "A".repeat(120), 201],
      ["121 caracteres, logo acima do maximo", "A".repeat(121), 400],
      ["so espacos", "     ", 400],
    ])("CT-041 nome com %s", async (_rotulo, nome, esperado) => {
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ nome }));

      expect(resp.status).toBe(esperado);
    });
  });

  describe("RN05 - CPF", () => {
    test("CT-042 CPF com digitos verificadores corretos e aceito", async () => {
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ cpf: cpfValido() }));

      expect(resp.status).toBe(201);
    });

    test("CT-043 CPF com 11 digitos e digito verificador errado e recusado", async () => {
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ cpf: cpfDigitoErrado() }));

      // A RN05 exige digitos verificadores corretos, nao apenas 11 digitos.
      expect(resp.status).toBe(400);
    });

    test.each([
      ["10 digitos", "1234567890"],
      ["12 digitos", "123456789012"],
      ["vazio", ""],
      ["com letras", "abc.def.ghi-jk"],
    ])("CT-044 CPF invalido: %s", async (_rotulo, cpf) => {
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ cpf }));

      expect(resp.status).toBe(400);
    });

    test("CT-045 CPF repetido entre pacientes e recusado", async () => {
      const cpf = cpfValido();
      const primeira = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ cpf }));
      expect(primeira.status).toBe(201);

      const segunda = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ cpf }));

      // A RN05 exige CPF unico entre os pacientes.
      expect(segunda.status).toBe(409);
    });
  });

  describe("RN05 - Data de nascimento e telefone", () => {
    test("CT-046 data de nascimento no futuro e recusada", async () => {
      const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ dataNascimento: amanha }));

      // A RN05 exige data de nascimento nao posterior a hoje.
      expect(resp.status).toBe(400);
    });

    test("CT-047 data de nascimento ausente e recusada", async () => {
      const corpo = novaFicha();
      delete corpo.dataNascimento;
      const resp = await api().post("/api/pacientes").set("Authorization", `Bearer ${secretaria}`).send(corpo);

      expect(resp.status).toBe(400);
    });

    test("CT-048 data de nascimento em formato invalido e recusada", async () => {
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ dataNascimento: "30/02/1990" }));

      expect(resp.status).toBe(400);
    });

    test.each([
      ["sem DDD", "99999-9999"],
      ["com letras", "(83) 9999A-9999"],
      ["muito curto", "9999"],
    ])("CT-049 telefone invalido: %s", async (_rotulo, telefone) => {
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${secretaria}`).send(novaFicha({ telefone }));

      expect(resp.status).toBe(400);
    });
  });

  describe("Matriz 3.1 - Quem pode cadastrar e ver fichas", () => {
    test("CT-050 o medico nao cadastra ficha de paciente", async () => {
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${medico}`).send(novaFicha());

      expect(resp.status).toBe(403);
    });

    test("CT-051 o paciente nao cadastra ficha de paciente", async () => {
      const resp = await api().post("/api/pacientes")
        .set("Authorization", `Bearer ${paciente}`).send(novaFicha());

      expect(resp.status).toBe(403);
    });

    test("CT-052 o paciente nao lista todas as fichas", async () => {
      const resp = await api().get("/api/pacientes").set("Authorization", `Bearer ${paciente}`);

      expect(resp.status).toBe(403);
    });

    test("CT-053 o paciente ve a propria ficha em Meu perfil", async () => {
      const resp = await api().get("/api/pacientes/eu").set("Authorization", `Bearer ${paciente}`);

      expect(resp.status).toBe(200);
      expect(resp.body.cpf).toBeTruthy();
    });

    test("CT-054 o medico nao ve a ficha de um paciente que nunca atendeu", async () => {
      const ficha = await criarFicha(admin);
      const resp = await api().get(`/api/pacientes/${ficha._id}`).set("Authorization", `Bearer ${medico}`);

      expect(resp.status).toBe(403);
    });

    test("CT-055 ficha inexistente responde 404", async () => {
      const resp = await api().get("/api/pacientes/000000000000000000000000")
        .set("Authorization", `Bearer ${secretaria}`);

      expect(resp.status).toBe(404);
    });
  });
});
