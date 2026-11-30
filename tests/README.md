# Testes automatizados - MedAgenda

Testes de sistema, caixa-preta, feitos com Jest e Supertest. Conversam com a API por HTTP, como
qualquer usuário.

## Instalação

Node.js 20 ou superior:

```bash
cd tests
npm install
```

## Como executar

```bash
# 1. sistema rodando (na pasta raiz com o docker-compose.yml)
docker compose up -d

# 2. banco no estado inicial - antes de CADA rodada
docker compose exec api npm run seed

# 3. a suíte (na pasta tests)
npm test
```

O passo 2 não é opcional: os casos contam com o banco limpo, e dados de uma rodada anterior fazem
testes falharem pelo motivo errado.

Outros comandos:

```bash
npm run test:rel                          # gera relatorios/resultados.xml
npx jest casos/agendamento.test.js        # um arquivo só
API_URL=http://192.168.0.10:3000 npm test # API em outro endereço
```

## O que cada arquivo cobre

| Arquivo | Requisitos |
|---|---|
| `casos/autenticacao.test.js` | RF01, RN02, RN04, RNF02 |
| `casos/usuarios.test.js` | RF02, RN01 a RN04, RN06 |
| `casos/pacientes.test.js` | RF03, RN05 |
| `casos/agendamento.test.js` | RF04 a RF06, RN07 a RN10 |
| `casos/ciclo-consulta.test.js` | RF07, RF08, RN11 a RN13 |
| `casos/permissoes.test.js` | Matriz 3.1, RNF02 |
| `casos/perfil.test.js` | RF14, RN03 |
| `casos/nao-funcionais.test.js` | RNF06, RNF07, RN19 |

São 156 casos. Os helpers em `helpers/` cuidam de login, geração de CPF, datas e criação de massa.

## Pontos de atenção

Os testes rodam em série (`maxWorkers: 1`), porque o sistema sob teste é compartilhado.

Nenhum caso usa data fixa. O seed recalcula as consultas a partir do dia em que roda, então as
datas são sempre relativas ao momento da execução.

A suíte assume que a máquina está no mesmo fuso da API (`America/Sao_Paulo`). Em outro fuso, os
casos de limite de bloco de agenda precisam de ajuste.

O limite de 30 dias do retorno gratuito (RN10) não é coberto: exige uma consulta já realizada
nessa distância, o que precisa de massa preparada direto no banco.