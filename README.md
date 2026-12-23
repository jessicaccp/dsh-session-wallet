---
description: "Mostra o saldo da conta DeepSeek e o gasto estimado de cada sessão na barra do compositor do DeepSeek Harness."
kind: "package-bundle"
---

# dsh-session-wallet

Português do Brasil

## Resumo

`dsh-session-wallet` é um plugin comunitário para o DeepSeek Harness Web e Desktop. Ele acrescenta à barra abaixo do compositor uma leitura discreta com o **saldo real da conta DeepSeek conectada** e uma **estimativa em dólar do gasto da sessão atual**, atualizada conforme as respostas do modelo são concluídas.

A leitura e o painel de detalhes seguem a linguagem visual das estatísticas nativas do Harness. O plugin não é afiliado à DeepSeek e o gasto exibido é uma estimativa local, não a fatura oficial da conta.

## Índice

- [Usar este plugin](#usar-este-plugin)
- [Entender a implementação](#entender-a-implementacao)
- [Explorando mais](#explorando-mais)
- [Experiência do modelo](#experiencia-do-modelo)
- [Limitações conhecidas](#limitacoes-conhecidas)
- [Desenvolvimento](#desenvolvimento)

-----

<a id="usar-este-plugin"></a>
## Usar este plugin

O bundle requer o **DeepSeek Harness `^0.3.0-rc.5`** (`engines.dsh`) no Web ou Desktop. O pacote local chama-se `@local/session-wallet` e não é publicado no npm.

### Instalação

Clone o repositório e instale o diretório como bundle local em **Plugins → Adicionar plug-in**, ou pelo gerenciador de plugins do seu perfil:

```powershell
git clone https://github.com/jessicaccp/dsh-session-wallet.git
```

O manifesto [`package.json`](package.json) e o patch [`cordis.patch.yml`](cordis.patch.yml) registram a linha `session-wallet`. A instalação fica ativa sem reiniciar o Harness quando o Hot Module Replacement do perfil está disponível.

### O que aparece

No rodapé do compositor, ao lado das leituras nativas de atividade, tokens e contexto, surge a leitura:

```text
Saldo US$9,77 · Gasto ~US$0,5201
```

- **Saldo** — soma dos saldos de recarga e bônus da conta conectada, na moeda original da carteira (`US$` ou `¥`).
- **Gasto** — estimativa em dólares americanos do consumo acumulado naquela sessão. `~` significa aproximadamente; `≥` significa pelo menos, quando há chamadas sem tarifa cadastrada.

A leitura usa o mesmo tom terciário, tamanho de fonte, raio de hover e tratamento de foco das estatísticas nativas. Ao repousar o ponteiro por 200 ms, aparece o tooltip do tema com o texto curto **Abrir detalhes**. Clique, `Enter` ou `Espaço` abrem o painel; `Esc` ou clique fora fecham.

#### Largura estável

Saldo e gasto ocupam slots próprios com algarismos tabulares e alinhamento à direita. O slot nunca encolhe e só cresce quando um valor ultrapassa o maior comprimento já exibido naquela montagem. A reserva inicial cobre um saldo em dólar de até US$ 99,99 e um gasto abaixo de US$ 10,00; valores maiores podem expandir o slot uma vez. O gasto usa quatro casas decimais fixas.

Atualizações em segundo plano mantêm o último saldo conhecido visível. `…` aparece somente antes da primeira resposta. O restante do layout ainda acompanha as preferências de fonte, zoom e tema do Harness.

### Painel de detalhes

O painel usa a mesma superfície de menu, sombra, desfoque, tipografia e hierarquia dos diálogos nativos de estatísticas e uso de token. Ele contém três blocos:

| Bloco | Conteúdo |
|---|---|
| **Saldo da conta** | Total disponível e valores originais de **Recarga** e **Bônus** |
| **Gasto da sessão** | Estimativa em dólar, avisos de chamadas sem preço e de moedas diferentes |
| **Tokens da estimativa** | Total em `tok` e valores por bucket: entrada sem cache, entrada em cache, gravação de cache quando houver e saída |

O rodapé mostra o horário da última consulta bem-sucedida e a ação **Atualizar**. Não há botão de fechar próprio; o foco entra no painel ao abrir, `Tab` alcança **Atualizar** e `Esc` devolve o foco à leitura. Em janelas estreitas, os rótulos da barra se recolhem, mas continuam disponíveis no nome acessível e no painel.

### De onde vêm os números

#### Saldo

O plugin chama a operação `getBalance` do serviço de conta DeepSeek já instalado no Harness. Nenhuma credencial passa pelo plugin e ele não faz chamadas de rede próprias. O saldo é consultado ao abrir a sessão, ao iniciar ou terminar uma execução, ao voltar para a janela, a cada 30 segundos enquanto a página está visível e ao clicar em **Atualizar**.

Sem conta conectada, a leitura mostra `Saldo —` e o painel orienta a entrar nas Configurações. Uma conta que usa apenas chave de API não expõe a carteira da Plataforma. Se uma atualização falha, o último saldo conhecido permanece com um ícone de alerta e o painel informa que está desatualizado. Se o ambiente não oferecer `getBalance`, o painel diz isso em vez de sugerir novas tentativas.

#### Gasto da sessão

Uma projeção somente leitura no Host, `sessionWallet`, deriva o gasto do log durável. Ela segue as regras do medidor de tokens do Harness para substituir amostras de uma mesma tentativa e somar retentativas explícitas. Cada tentativa usa a rota e o horário do evento, com os tokens reportados pelo provedor:

| Bucket | Tarifa aplicada |
|---|---|
| Entrada sem cache (`inputTokens`) | cache miss de entrada |
| Leitura de cache (`cacheReadTokens`) | cache hit de entrada |
| Gravação de cache (`cacheWriteTokens`) | cache miss de entrada, pois a tabela pública não tem tarifa separada de escrita |
| Saída (`outputTokens`) | tarifa de saída |

Tarifas padrão em **USD por 1 milhão de tokens**, conforme a [página pública de preços da DeepSeek API](https://api-docs.deepseek.com/quick_start/pricing/) consultada em 23/12/2026:

| Modelo | Período | Cache hit | Cache miss | Saída |
|---|---|---|---|---|
| `deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp` | Pico | US$ 0,006 | US$ 0,30 | US$ 1,20 |
| idem | Fora de pico | US$ 0,003 | US$ 0,15 | US$ 0,60 |
| `deepseek-v4-pro` | Pico | US$ 0,044 | US$ 1,32 | US$ 3,96 |
| idem | Fora de pico | US$ 0,022 | US$ 0,66 | US$ 1,98 |

O pico padrão é das 01:00 às 04:00 e das 06:00 às 10:00 UTC, de segunda a sexta-feira. Fins de semana são sempre fora de pico e feriados só são considerados se listados na configuração. As tarifas padrão valem para as rotas `deepseek-account` e `deepseek-official`; outros provedores ou modelos sem tarifa geram aviso e ficam fora do valor estimado.

### Configuração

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

-----

<a id="entender-a-implementacao"></a>
## Entender a implementação

O bundle tem duas metades. O Host registra uma única projeção de sessão; o Client apenas apresenta os valores já calculados e consulta o saldo pela operação remota existente.

<details>
<summary>Detalhes de implementação — clique para expandir</summary>

| Arquivo | Responsabilidade |
|---|---|
| [`index.js`](index.js) | Normaliza a configuração e registra `sessionWallet` em `ctx.sessionProjections` |
| [`lib/pricing.js`](lib/pricing.js) | Tarifas públicas padrão, validação da configuração, janela de pico UTC e cálculo em nanoUSD inteiros |
| [`lib/projection.js`](lib/projection.js) | Fold puro sobre eventos duráveis, substituição de amostras, retentativas e relatório de rotas sem preço |
| [`client.js`](client.js) | Entrada em `conversation.composer.dock`, leitura do saldo, slots estáveis, tooltip, diálogo e dicionários `en`/`pt` |
| [`cordis.patch.yml`](cordis.patch.yml) | Insere a linha `session-wallet` que carrega o bundle |
| [`locale/en.json`](locale/en.json), [`locale/pt.json`](locale/pt.json) | Título e descrição do plugin no inventário |
| [`icon.svg`](icon.svg) | Arte original da carteira para o gerenciador de plugins |

O saldo fica apenas na memória do renderer. A projeção contém custo agregado e contadores de tokens, sem credenciais, e pode entrar no checkpoint local de projeções do Harness. O plugin não grava eventos de sessão, não modifica o histórico e não guarda preferências próprias. Desabilitar ou remover o bundle retira a leitura e a projeção sem apagar dados da sessão.

</details>

-----

<a id="explorando-mais"></a>
## Explorando mais

- [Preços públicos da DeepSeek API](https://api-docs.deepseek.com/quick_start/pricing/) — tabela usada como padrão e sujeita a alterações da DeepSeek.
- [Documentação do DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/en/guide/quickstart) — instalação, perfis e gerenciamento de plugins.
- [Código-fonte de `dsh-session-wallet`](https://github.com/jessicaccp/dsh-session-wallet) — issues e contribuições.

-----

<a id="experiencia-do-modelo"></a>
## Experiência do modelo

Nenhuma. O plugin não adiciona prompts, ferramentas, mensagens ou chamadas de modelo. A projeção apenas lê eventos que o Harness já gravou, e a consulta de saldo usa o canal de conta existente sem entrar no contexto do modelo.

#### Efeito no cache KV

Nenhum. A leitura e o painel são somente de apresentação e não alteram o prefixo das requisições.

-----

<a id="limitacoes-conhecidas"></a>
## Limitações conhecidas

- **É uma estimativa, não uma fatura.** O valor pode divergir da cobrança oficial por descontos, promoções, impostos, arredondamentos ou regras comerciais não representadas na tabela pública.
- **As tarifas padrão são estáticas.** Foram consultadas em 23/12/2026 e não são atualizadas automaticamente pelo plugin; ajuste `models` quando a DeepSeek alterar preços ou use outra rota.
- **Algumas chamadas podem ficar de fora.** Chamadas auxiliares sem consumo registrado no log daquela sessão, sessões de subagentes e outros produtos não entram na estimativa. Rotas ou modelos desconhecidos aparecem com aviso e prefixo `≥`.
- **O calendário de pico não conhece feriados automaticamente.** Liste feriados em `holidays` para tratá-los como fora de pico. Gravações de cache são cobradas como cache miss por falta de tarifa pública separada.
- **Gasto é exibido em USD.** O saldo permanece na moeda original da carteira e não há conversão cambial; quando as moedas diferem, o painel avisa.
- **A largura reservada tem limites.** Valores que crescem além da reserva inicial — saldo a partir de US$ 100,00 ou gasto a partir de US$ 10,00 — ampliam o slot uma vez. Mudanças de fonte, zoom, idioma ou tema podem alterar o layout como um todo.
- **O saldo depende da conta DeepSeek.** Chaves de API isoladas não fornecem a carteira da Plataforma, e a leitura pode atrasar ou falhar conforme a rede e o servidor.

-----

<a id="desenvolvimento"></a>
## Desenvolvimento

O projeto não tem dependências externas de runtime, etapa de build ou instalação via npm. Os módulos de preço e projeção são JavaScript puro; o Client é um módulo carregado pelo próprio Harness.

```powershell
git clone https://github.com/jessicaccp/dsh-session-wallet.git
cd dsh-session-wallet
npm test
```

A suíte atual tem **25 testes**: regras de preço e pico/fora de pico em [`test/pricing.test.mjs`](test/pricing.test.mjs), fold e retentativas em [`test/projection.test.mjs`](test/projection.test.mjs) e registro, dicionários e contrato visual em [`test/client-contract.test.mjs`](test/client-contract.test.mjs).

Ao contribuir, mantenha a leitura compacta alinhada aos tokens do tema, textos novos nos dois idiomas e nenhuma coleta de credenciais ou envio de dados para serviços do plugin.
