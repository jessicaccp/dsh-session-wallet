# Carteira da sessão

Plugin do DeepSeek Harness que mostra, ao lado do compositor, o saldo da sua conta DeepSeek e uma estimativa do que a sessão atual já gastou em chamadas de modelo.

## O que aparece

No rodapé do compositor, ao lado das leituras nativas de atividade e tokens, surge uma leitura com o mesmo acabamento discreto delas: ícone e texto herdados do tom terciário do tema, sem borda, fundo ou destaque de cor. A leitura é um botão apenas para abrir os detalhes; em repouso, não parece um controle separado. Ela mostra:

- **Saldo** — soma dos saldos de recarga e bônus da conta DeepSeek conectada, na moeda original da carteira (US$ ou ¥).
- **Gasto** — estimativa em dólares americanos do gasto acumulado naquela sessão. O valor usa `~` (aproximadamente) quando todas as chamadas registradas têm tarifa e `≥` (pelo menos) quando alguma chamada ficou fora da estimativa.

Para não mover o dock enquanto os números mudam, cada valor ocupa um slot de largura reservada com algarismos tabulares: o slot já nasce com largura suficiente para valores correntes, cresce apenas se algum valor ficar maior do que tudo o que já foi exibido naquela montagem e nunca encolhe. Uma atualização em segundo plano mantém o último saldo carregado visível; `…` é só o estado inicial antes da primeira resposta, dentro do mesmo slot. A reserva inicial cobre um saldo em dólar de até US$ 99,99 e um gasto estimado abaixo de US$ 10. Assim, um remonte ou recarregamento do plugin não colapsa a leitura nessa faixa; se o saldo chegar a US$ 100,00 ou o gasto a US$ 10,00, o slot cresce uma vez para o novo dígito e passa a reservar essa largura. O gasto é exibido com quatro casas decimais fixas para manter o comprimento previsível.

O valor do gasto é recalculado a cada resposta de modelo concluída, inclusive tentativas que reportaram consumo antes de um erro ou cancelamento. Ele aparece com a mesma leitura tanto com a sessão em execução quanto parada.

A leitura expõe o resumo completo como nome acessível, responde ao hover e ao foco como as leituras nativas clicáveis e abre detalhes com clique, `Enter` ou `Espaço`. Ao repousar o ponteiro sobre ela, surge depois de 200 ms o mesmo balão de tooltip do Harness — superfície e tipografia próprias do tema, com o texto curto **Abrir detalhes** — em vez do tooltip nativo do navegador. O balão some ao clicar, sair com o ponteiro ou abrir o painel. O painel segue o desenho dos diálogos nativos de estatísticas e uso de token: mesma superfície de menu, tipografia, cabeçalhos com ícone, título à esquerda e valor principal à direita, linha divisória e linhas de detalhe rótulo–valor. Ele reúne três blocos no mesmo cartão: **Saldo da conta** (com recarga e bônus), **Gasto da sessão** e **Tokens da estimativa** (total e valores por bucket em `tok`). No fim ficam a nota de que é uma estimativa local e um rodapé discreto com o horário da última consulta e a ação **Atualizar**. Se o saldo estiver em moeda diferente de US$, o painel avisa que não há conversão cambial. Não há botão de fechar próprio: `Esc`, clique fora ou novo clique na leitura fecham o painel. Ao abrir, o foco vai para o painel e `Tab` alcança **Atualizar**; `Esc` devolve o foco à leitura. Em janelas estreitas, os rótulos da leitura se recolhem e o painel continua exibindo os nomes completos.

## De onde vêm os números

### Saldo

O plugin usa a operação `getBalance` do serviço de conta DeepSeek já instalado no Harness. Nenhuma credencial passa pelo plugin e não há chamada de rede própria. O saldo é consultado ao abrir a sessão, ao iniciar ou terminar uma execução, ao voltar para a janela, a cada 30 segundos enquanto a página está visível e ao clicar em **Atualizar**.

Se não houver conta conectada, a leitura mostra `Saldo —` e o painel orienta a entrar nas Configurações. Se a conta usar apenas uma chave de API, o saldo da carteira da Plataforma não estará disponível. Quando uma atualização falha, o último saldo conhecido continua visível com um discreto ícone de alerta ao lado, e o painel avisa que ele está desatualizado. Se o ambiente não oferecer a consulta de saldo, o painel diz isso em vez de sugerir novas tentativas.

### Gasto da sessão

O Host registra uma projeção somente leitura, `sessionWallet`, derivada do log durável da sessão. Ela segue as mesmas regras de substituição do medidor de tokens do Harness para amostras de uma mesma tentativa e para retentativas explícitas. Cada tentativa é precificada pela rota e pelo horário do evento, usando os tokens informados pelo provedor:

| Bucket | Tarifa aplicada |
|---|---|
| Entrada sem cache (`inputTokens`) | cache miss de entrada |
| Leitura de cache (`cacheReadTokens`) | cache hit de entrada |
| Gravação de cache (`cacheWriteTokens`) | cache miss de entrada, pois a tabela pública não tem tarifa separada de escrita |
| Saída (`outputTokens`) | tarifa de saída |

Tarifas padrão em **USD por 1 milhão de tokens**, conforme a [página pública de preços da DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/) consultada em 23/12/2026:

| Modelo | Período | Cache hit | Cache miss | Saída |
|---|---|---|---|---|
| `deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp` | Pico | US$ 0,006 | US$ 0,30 | US$ 1,20 |
| idem | Fora de pico | US$ 0,003 | US$ 0,15 | US$ 0,60 |
| `deepseek-v4-pro` | Pico | US$ 0,044 | US$ 1,32 | US$ 3,96 |
| idem | Fora de pico | US$ 0,022 | US$ 0,66 | US$ 1,98 |

Por padrão, considera-se pico das 01:00 às 04:00 e das 06:00 às 10:00 UTC, de segunda a sexta-feira. Fins de semana são sempre fora de pico. O calendário padrão não inclui feriados; liste datas `YYYY-MM-DD` em `holidays` se quiser tratá-las como fora de pico. As tarifas padrão só se aplicam às rotas `deepseek-account` e `deepseek-official`. Outros modelos ou provedores aparecem no aviso de chamadas fora da estimativa em vez de receberem um palpite.

O valor é uma **estimativa local**, não a fatura oficial. Ele não inclui chamadas auxiliares que não tenham consumo registrado no log daquela sessão, sessões de subagentes, descontos, promoções, impostos, flutuação cambial ou mudanças futuras de preço. O saldo pode ficar em CNY enquanto o gasto estimado fica em USD; não há conversão cambial.

## Configuração

Os padrões funcionam sem configuração. Para ajustar tarifas ou intervalo, edite a linha `session-wallet` no patch do perfil. Os valores de `models` são mesclados sobre a tabela padrão; use `null` para retirar um modelo da tabela.

```yaml
- id: session-wallet
  name: '@local/session-wallet'
  config:
    refreshMs: 30000          # 0 desliga a consulta periódica; mínimo positivo: 5000; máximo: 3600000
    providers:
      - deepseek-account
      - deepseek-official
    peakWindowsUtc:           # pares [início, fim) em horas UTC; [] torna tudo fora de pico
      - [1, 4]
      - [6, 10]
    holidays:                 # datas UTC tratadas como fora de pico
      - '2027-01-01'
    models:
      meu-modelo:
        peak:
          cacheHit: 0.006
          cacheMiss: 0.3
          output: 1.2
        offPeak:              # omitido: metade das tarifas de pico
          cacheHit: 0.003
          cacheMiss: 0.15
          output: 0.6
```

Alterações de tarifa valem para eventos processados depois da reaplicação do plugin; para recontar todo o histórico com a nova tabela, recarregue o plugin ou reinicie o Harness.

## Privacidade, limites e desinstalação

- O plugin não cria eventos de sessão, não altera o histórico e não guarda preferências, tokens ou valores de saldo em disco. A projeção pode ser incluída no checkpoint local de projeções do Harness.
- A leitura do saldo usa o canal remoto autenticado já existente. Os valores exibidos não saem do seu Harness.
- Desabilitar ou remover o bundle retira a leitura e a projeção. Nenhum dado da sessão é apagado.
- O plugin foi feito para a versão `0.3.0-rc.5` do Harness (`engines.dsh: ^0.3.0-rc.5`).

## Desenvolvimento

Os módulos de preço e projeção são JavaScript puro, sem dependências externas. Para rodar os testes:

```powershell
npm test
```
