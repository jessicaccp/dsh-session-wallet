# dsh-session-wallet

Plugin para o **DeepSeek Harness** que mostra o saldo da conta DeepSeek e o gasto estimado da sessão abaixo do compositor.

Requer Harness `^0.3.0-rc.5` (Web ou Desktop) e uma conta DeepSeek conectada para exibir o saldo.

## Instalação

```powershell
git clone https://github.com/jessicaccp/dsh-session-wallet.git
```

No Harness, abra **Plugins → Adicionar plug-in** e selecione a pasta clonada. O pacote local chama-se `@local/session-wallet` e não é publicado no npm.

## Uso

A leitura aparece ao lado das estatísticas nativas:

`Saldo US$9,77 · Gasto ~US$0,5201`

- **Saldo:** recarga + bônus da conta conectada, na moeda original.
- **Gasto:** estimativa em dólar do consumo da sessão. `~` significa aproximadamente; `≥` significa pelo menos, quando há chamadas sem tarifa.

Clique na leitura para abrir o painel com **Saldo da conta**, **Gasto da sessão** e **Tokens da estimativa**. Ele mostra o horário da última consulta, permite **Atualizar** e avisa sobre modelos sem preço ou moedas diferentes. `Esc` ou clique fora fecham.

O saldo é consultado ao abrir a sessão, ao iniciar ou terminar uma execução, ao voltar para a janela, a cada 30 segundos e manualmente. Em caso de falha, o último valor permanece com aviso de desatualizado.

Os números usam algarismos tabulares e larguras reservadas para não mover a barra durante o uso. Um slot só cresce se o valor superar o maior comprimento já exibido.

## Cálculo

O saldo vem de `getBalance`, o serviço de conta já presente no Harness. O plugin não acessa credenciais nem faz chamadas próprias de rede.

O gasto usa os tokens reportados pelo provedor em cada resposta concluída, incluindo retentativas. Tarifas padrão em **USD por 1 milhão de tokens**, consultadas em 23/12/2026:

| Modelo | Período | Cache hit | Cache miss | Saída |
|---|---|---|---|---|
| `deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp` | Pico | 0,006 | 0,30 | 1,20 |
| idem | Fora de pico | 0,003 | 0,15 | 0,60 |
| `deepseek-v4-pro` | Pico | 0,044 | 1,32 | 3,96 |
| idem | Fora de pico | 0,022 | 0,66 | 1,98 |

Pico padrão: 01:00–04:00 e 06:00–10:00 UTC, de segunda a sexta. Fins de semana são fora de pico. Gravação de cache é cobrada como cache miss. Rotas padrão: `deepseek-account` e `deepseek-official`.

O valor é uma **estimativa local**, não a fatura oficial. Tarifas não são atualizadas automaticamente; chamadas auxiliares fora do log, subagentes, descontos e impostos podem não entrar na conta. O gasto é sempre em USD, sem conversão cambial.

## Configuração

Os padrões funcionam sem ajustes. Para alterar tarifas, horários ou intervalo, edite a linha `session-wallet` no patch do perfil e reaplique o plugin:

```yaml
- id: session-wallet
  name: '@local/session-wallet'
  config:
    refreshMs: 30000                 # 0 desliga a consulta periódica
    providers: [deepseek-account, deepseek-official]
    peakWindowsUtc: [[1, 4], [6, 10]]
    holidays: ['2027-01-01']         # datas UTC tratadas como fora de pico
    models:
      meu-modelo:                    # mesclado sobre a tabela padrão; null remove
        peak: { cacheHit: 0.006, cacheMiss: 0.3, output: 1.2 }
        offPeak: { cacheHit: 0.003, cacheMiss: 0.15, output: 0.6 }
```

## Desenvolvimento

Sem dependências próprias de runtime ou etapa de build. Os testes cobrem tarifas, projeção, retentativas e contrato do client:

```powershell
npm test
```
