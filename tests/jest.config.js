module.exports = {
  testEnvironment: "node",
  testMatch: ["**/casos/**/*.test.js"],
  globalSetup: "./helpers/setup-global.js",
  testTimeout: 30000,
  verbose: true,
  // os testes compartilham um unico sistema; rodar em serie evita interferencia
  maxWorkers: 1,
};
