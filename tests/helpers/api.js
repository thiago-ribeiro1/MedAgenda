const request = require("supertest");

const BASE_URL = process.env.API_URL || "http://localhost:3000";

/** Cliente HTTP apontando para a API em execucao (teste de sistema, caixa-preta). */
const api = () => request(BASE_URL);

/** Atalho para enviar o token de autenticacao. */
const comToken = (req, token) => req.set("Authorization", `Bearer ${token}`);

module.exports = { api, comToken, BASE_URL };
