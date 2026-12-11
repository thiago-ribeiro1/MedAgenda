# Testes de carga e stress do MedAgenda (JMeter)

Testes da Parte D do projeto de Teste de Software. Rodam contra a API do MedAgenda local (http://localhost:3000/api).

## O que tem nesta pasta

| Arquivo / pasta | O que é |
|---|---|
| `usuarios.csv` | Contas de teste usadas pelos usuários virtuais (8 contas, recicladas) |
| `carga.jmx` | Teste de carga: 50 usuários, ramp-up de 60 s, 5 minutos, pausa de 1 a 3 s |
| `stress.jmx` | Teste de stress: degraus de 50, 100, 200, 400, 600 e 800 usuários a cada 2 min, e 3 min finais com 50 (recuperação) |
| `resultados/` | Arquivos `.jtl` gerados pelas execuções |
| `relatorios/carga/` e `relatorios/stress/` | Relatórios HTML do JMeter (abrir o `index.html`) |

## Requisitos

- Java 17 ou superior
- Apache JMeter 5.6.3
- MedAgenda rodando com `docker compose up --build`

## Como executar

Antes de cada teste, restaurar os dados na pasta do MedAgenda:

```
docker compose exec api npm run seed
```

Dentro desta pasta (`jmeter/`):

**Carga (5 minutos)**
```
jmeter -n -t carga.jmx -l resultados/carga.jtl -f -e -o relatorios/carga -Jjmeter.reportgenerator.overall_granularity=5000
```

**Stress (15 minutos)**
```
jmeter -n -t stress.jmx -l resultados/stress.jtl -f -e -o relatorios/stress -Jjmeter.reportgenerator.overall_granularity=10000
```

No Windows, use o caminho completo do `jmeter.bat`, por exemplo `C:\ferramentas\apache-jmeter-5.6.3\bin\jmeter.bat`.

## Critérios

- RNF03: p95 abaixo de 800 ms e erros abaixo de 1% nas requisições 05 Horários livres e 06 Agenda do dia, com 50 usuários
- Ruptura: degrau em que os erros passam de 5% ou o p95 passa de 5 s
