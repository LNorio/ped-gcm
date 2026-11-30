# PED — O que ainda falta do back-end (27/11/2026)

Levantamento do front de 27/11/2026. **Este documento substitui o [`PENDENCIAS-backend-2026-11-25.md`](PENDENCIAS-backend-2026-11-25.md) como lista do que falta.** Os documentos anteriores continuam valendo como histórico e para o contexto completo de cada item.

A base é a página de pendências do back-end de 26/11/2026 e o Swagger de **produção** (`ped.yaml`, `info.version` "2026-11-26"). As respostas do front às decisões de 26/11 estão em [`RESPOSTA-pendencias-2026-11-26.md`](RESPOSTA-pendencias-2026-11-26.md), e o contrato do cálculo no período em [`AJUSTE-backend-calculo-no-periodo-2026-11-26.md`](AJUSTE-backend-calculo-no-periodo-2026-11-26.md).

Aqui entram só os itens **não atendidos**, os **atendidos em parte** e o que o front precisa confirmar. Os itens já atendidos estão em "Recebido desde o último documento".

## Resumo

### Itens técnicos

| # | Item | O que falta do back-end | O que fica bloqueado no front | Prioridade |
| --- | --- | --- | --- | --- |
| 1 | D-2 — deploy do cálculo no período | Publicar em produção o que está "aguardando deploy" | O `"calculo do periodo"` que o front já envia é ignorado; não dá para validar de ponta a ponta | Alta |
| 2 | D-2 — meta via API em dashboard não mensal | Aceitar o `calculo do periodo` também nesses indicadores (opção a) | Indicador de meta via API novo não entra em dashboard não mensal (`400`) | Alta |
| 3 | D-2 — PDF da imagem e da prévia | Mostrar no PDF o cálculo usado, os valores mensais e a observação da meta | O usuário não vê de onde veio o resultado do período | Alta |
| 4 | D-2 — formato do alerta "Cálculo no período não definido" | Enviar um exemplo real do alerta em `alertas` | Se o formato não for o esperado, os alertas do dashboard deixam de abrir | Média |
| 5 | A-08 — lista dos métodos de pontuação | Dizer se haverá uma rota com os métodos disponíveis | O front mantém uma lista fixa (`padrao`) e precisa ser atualizado a cada método novo | Média |
| 6 | D-4 — confirmações da renovação do token | Responder às perguntas sobre `renovado: false`, `429` e logout | Só ajustes finos; a renovação já funciona | Baixa |
| 7 | Guias `FRONT-*.md` | Publicar ou enviar os guias citados na página de pendências | O front implementou só pelo Swagger e pela página | Média |
| 8 | Composição do DRG | Endpoint do outro sistema (EBITDA, ISV) | Prévia e PDF sem a composição; o negócio não deve encerrar períodos | Alta |
| 9 | F6.14\* — meta via API de ponta a ponta | Uma fonte SOAP real e o executor ligado | Estados `ok`/`erro` e `filiais sem meta` não validáveis | Média |
| 10 | A-11 — colaborador ↔ zona de venda e coleta | Coleta por Colaborador e Zona (decidido, futuro) | Dados externos dessas referências sem realizado | Baixa |
| 11 | F12.5 — link e status da tarefa no Bitrix24 | Retomar o item (em espera) e escolher A ou B | Só o número da tarefa, sem link nem status | Baixa |

### Decisões do negócio

| # | Item | Quem decide | Situação |
| --- | --- | --- | --- |
| D-2 | Pontos do cálculo no período | Negócio | Aberta. O back mantém o comportamento descrito na página |
| D-3 | Desempenho, volume e disponibilidade | Negócio e infraestrutura | Aberta. Só há limites por minuto |
| D-5 | Vínculo especial para dashboards de filiais | Negócio, com o back-end | Decidida; faltam os detalhes e o formato |
| A-08 | Métodos de pontuação novos | Negócio, por dashboard | Sob demanda; hoje só `padrao` |

### O que o front vai fazer

| Item | O que o front faz |
| --- | --- |
| A-20 — tipos no acesso do Admin | Enviar o JSON de `GET /api/ped/acesso` do usuário do caso "Departamento Pessoal", com o `perfil` |
| Prévia nova | Gerar uma prévia nova para validar `resumo."progresso por filial"` e o aviso único em `resumo.avisos` |

---

## Pendências técnicas

### 1. D-2 — deploy do cálculo no período

**Contexto.** A página de 26/11 marca a D-2 como "Entregue (aguardando deploy)". O front já está pronto (F7.15): o formulário de dashboard não mensal tem o campo obrigatório "Cálculo no período" em cada indicador, e o cadastro, a edição e a prévia da tarefa enviam `"calculo do periodo"` (`soma`, `media` ou `ultimo`). O detalhe é lido para preencher a edição.

**O que falta.** Publicar em produção. Até lá, o back-end ignora o campo e os dashboards não mensais seguem o comportamento anterior.

**Impacto no front.** Nenhum erro na tela, mas não conseguimos validar com dados reais: o detalhe com `calculo do periodo`, o histórico ("Calculo no periodo de \"X\": media -> soma"), o `400` do encerramento sem cálculo e a imagem congelada com `valores mensais`.

**Perguntas.**

1. Qual é a previsão do deploy?
2. Depois do deploy, podem enviar um JSON real do detalhe de um dashboard trimestral (`GET /api/ped/dashboards/{id}`) e da prévia do fechamento dele?

### 2. D-2 — meta via API em dashboard não mensal: opção (a)

**Contexto.** Hoje o indicador de meta via API **novo** em dashboard não mensal recebe `400` ("o indicador \"X\" usa meta via API e ainda nao aceita calculo no periodo em dashboard nao mensal"). O que já estava no dashboard segue aceito, sem cálculo.

**Decisão do negócio.** Opção **(a)**: aceitar o cálculo no período também nesses indicadores, com a mesma regra dos demais:

- o resultado do período combina os resultados mensais;
- a meta vinda da API acompanha o cálculo nos mesmos meses: `soma` soma as metas mensais, `media` faz a média, `ultimo` usa a meta do último mês com dado e meta;
- o campo passa a ser obrigatório também para esses indicadores;
- os dashboards já existentes sem cálculo passam a ter o alerta "Cálculo no período não definido..." e o encerramento recusado (`400`) até a escolha.

**Impacto no front.** Nenhuma mudança na tela: o campo já é obrigatório em todos os indicadores do dashboard não mensal. Enquanto o ajuste não chega, o front mostra a mensagem do `400` atual no formulário.

**Pergunta.** Qual é a previsão?

### 3. D-2 — PDF da imagem congelada e da prévia

**Contexto.** A imagem congelada é montada pelo back-end; o front só a apresenta (PDF embutido e download). Por isso o front **não** monta no navegador uma tabela com os `valores mensais`.

**O que falta.** Em dashboard não mensal, o PDF da imagem e o da prévia devem mostrar, em cada indicador:

- o cálculo usado: "Somar", "Fazer a média" ou "Usar só o último valor";
- os valores mensais usados: mês, realizado e meta;
- a observação com a regra da meta (ex.: "Meta: soma das metas de 2 mes(es).").

As imagens congeladas antes do ajuste continuam como estão.

**Impacto no front.** Sem isso, quem consulta a imagem vê o resultado do período, mas não de onde ele veio.

**Pergunta.** Qual é a previsão?

### 4. D-2 — formato do alerta "Cálculo no período não definido"

**Contexto.** O front mostra os `alertas` do dashboard e valida cada item. Hoje ele espera `indicador`, `motivo` e `"pontos afetados"` **numérico**.

**Formato esperado.**

```json
"alertas": [
  {
    "indicador": "Nome do indicador",
    "motivo": "Cálculo no período não definido: edite o dashboard e escolha o cálculo de cada indicador.",
    "pontos afetados": 40
  }
]
```

**Impacto no front.** Se o alerta novo vier com outro formato (por exemplo, sem `indicador` ou com `"pontos afetados": null`), a resposta é recusada como inválida e os alertas do dashboard deixam de aparecer.

**Perguntas.**

1. O alerta novo segue o formato acima? `"pontos afetados"` pode vir `null`?
2. Podem enviar um exemplo real, depois do deploy?

### 5. A-08 — lista dos métodos de pontuação

**Contexto.** O front implementou o `metodo de pontuacao` (F7.16):

- o formulário de dashboard tem o campo obrigatório "Método de pontuação", que começa em "Padrão" e é enviado no cadastro, na edição e na prévia da tarefa;
- a edição vem preenchida pelo detalhe; `null` vira "Padrão";
- um código que o front não conhece aparece como "{código} (indisponível)" e impede salvar até a escolha de um método válido;
- na prévia do fechamento, a pontuação com `calculada: false` mostra "Não calculada: {motivo}".

**O que falta.** A lista de métodos está fixa no front (`padrao`). A cada método novo, o front precisa ser atualizado e publicado.

**Formato sugerido.** Uma rota simples, por exemplo `GET /api/ped/metodos-pontuacao`:

```json
[
  { "codigo": "padrao", "nome": "Padrão", "disponivel": true }
]
```

**Perguntas.**

1. Haverá uma rota com os métodos disponíveis? Se não, o back-end avisa o front antes de publicar um método novo?
2. O `metodo de pontuacao` pode vir como texto vazio (`""`) na resposta, ou só `null` ou um código?

### 6. D-4 — confirmações da renovação do token

**Contexto.** O front implementou a D-4 (F2.15):

- guarda o `expira em` do login;
- chama `POST /api/renovar-token` nas últimas 2 h do token, só enquanto o usuário está usando o sistema (sem interação por 30 min, não renova);
- com `401` "sessao expirada; entre novamente" (limite de 72 h), mostra o aviso "Sua sessão termina às HH:MM. Salve o que estiver fazendo e entre novamente antes desse horário.";
- "Sair" chama `POST /logout` sem esperar a resposta; uma falha do logout não impede a saída.

**Perguntas.**

1. Em que casos `POST /api/renovar-token` devolve `renovado: false` **dentro** da janela de 2 h? Hoje o front tenta de novo a cada 30 s enquanto o usuário estiver ativo. Está bom, ou preferem outro intervalo?
2. O `429` da renovação traz `Retry-After`? Sem ele, o front espera 60 s.
3. O logout invalida o token na hora? Uma requisição que estava em andamento com o token antigo recebe `401`?

### 7. Guias `FRONT-*.md`

**Contexto.** A página de pendências cita os guias `docs/FRONT-d2-calculo-no-periodo-dashboard.md`, `docs/FRONT-a08-metodo-pontuacao.md`, `docs/FRONT-d1-sem-filial-ve-todas.md` e `docs/FRONT-d4-sessao-renovacao.md`, além de `docs/FRONT-resposta-verificacao-swagger-2026-11-25.md` e `docs/FRONT-resposta-pendencias-2026-11-25.md`. No servidor, os guias dão `404`.

**Impacto no front.** O front implementou D-1, D-2, D-4 e A-08 só pelo Swagger e pela página de pendências. Algum detalhe que esteja só nos guias pode ter ficado de fora.

**Pergunta.** Podem publicar os guias junto do Swagger ou enviá-los?

### 8. Composição do DRG

**Situação.** Depende de outro sistema criar o endpoint do EBITDA e do ISV. Sem previsão.

**O que o front faz.** Mostra o aviso uma vez e segue a recomendação da página: **não encerrar períodos** enquanto a composição não existir.

**Pergunta.** Há previsão do outro sistema? Assim que houver, avisem para validarmos a prévia e o PDF com a composição antes de liberar encerramentos.

### 9. F6.14\* — meta via API de ponta a ponta

**Situação.** O executor está desligado de propósito, e não há fonte SOAP real de meta via API (a que existe é de teste).

**Impacto no front.** É a única atividade pendente da fase de Indicadores e só fecha com o resultado real de uma consulta (`ok`, `erro`, "Última consulta" e `filiais sem meta`).

**Pedido.** Quando houver uma fonte SOAP real, avisem antes de ligar o executor, para o front acompanhar a simulação e a primeira consulta.

### 10. A-11 — vínculo colaborador ↔ zona de venda e coleta

**Situação.** Decidido para o futuro, sem data: os webservices poderão usar o código do colaborador e, por ele, a zona de venda. Nada a fazer agora.

**O que o front faz.** Mantém "sem coleta ainda" para Colaborador e Zona. O negócio foi orientado a evitar dados externos dessas referências em dashboards ativos.

### 11. F12.5 — link e status da tarefa no Bitrix24

**Situação.** Em espera.

**Quando retomar.** O front prefere a **opção B** (`link` pronto na `tarefa bitrix`), com `status bitrix` vindo do comando de sincronização agendado. Ver o item 10 do documento de 25/11.

---

## Decisões do negócio que podem envolver o back-end

### D-2. Pontos do cálculo no período a confirmar

O back-end mantém hoje os comportamentos abaixo. O front registrou as dúvidas e responde em separado depois da confirmação do negócio:

1. **Mês aberto incompleto:** a soma compara o realizado parcial com a meta cheia.
2. **Apontamento sim/não:** conta como 0 ou 1.
3. **Mês com apontamentos parciais:** usa só os que foram lançados.
4. **Indicador base da faixa fora da lista do dashboard:** segue o cálculo antigo. Falta decidir se ele precisa de cálculo próprio.

### D-3. Desempenho, volume e disponibilidade

Sem mudança desde 25/11. O teste de carga do front continua sem limites de referência.

### D-5. Vínculo especial para dashboards de filiais

**Decisão.** Haverá um vínculo especial para dashboards de filiais, sem colaborador.

**Pedido.** Combinar o formato com o front **antes** de implementar: como o vínculo se cadastra, como convive com os vínculos atuais e o que muda nas imagens e no resumo de imagens do dashboard.

### A-08. Métodos de pontuação novos

Cada método novo depende da especificação do negócio por dashboard. Pedimos que o front seja avisado antes da publicação (ou que exista a rota do item 5), para o método aparecer no formulário.

---

## Recebido desde o último documento

Não precisam de resposta. O front já usa estes itens.

| Item | O que veio | No front |
| --- | --- | --- |
| D-1 — usuário sem filial | Sem filial própria e sem abrangência, vê e lança em todas as filiais; `400` "selecione uma filial para o preenchimento" quando falta a filial | Comportamento atual mantido |
| D-4 — sessão | `expira em` no login, `POST /api/renovar-token` (janela de 2 h, limite de 72 h), `POST /logout` e registro de acessos | F2.15: renovação silenciosa, aviso no fim da sessão e logout |
| A-08 — primeiro passo | `metodo de pontuacao` no dashboard (hoje só `padrao`); prévia com `calculada: false` e motivo; encerramento recusado com método indisponível | F7.16: campo "Método de pontuação" e motivo na prévia |
| D-2 — contrato | `calculo do periodo` por indicador no dashboard; `periodicidade` e `agregacao mensal` fora do indicador (aguardando deploy) | F7.15: campo "Cálculo no período" |
| Histórico diário dos dados externos | Uma linha por dia a cada coleta, sem consulta ainda | Nada a fazer até existir a consulta |

---

## Como responder

Para cada item, basta responder às perguntas numeradas da seção. Pedimos também:

1. **Um JSON real**, tirado do servidor que o front usa, depois do deploy da D-2:
   - `GET /api/ped/dashboards/{id}` de um dashboard não mensal com `calculo do periodo` e `metodo de pontuacao` (itens 1 e 5);
   - `GET /api/ped/dashboards/{id}` de um dashboard não mensal antigo, com o alerta "Cálculo no período não definido" (item 4);
   - `GET /api/ped/fechamentos/{id}/previa` desse dashboard (item 1).
2. **A versão do servidor** (`info.version` do Swagger) no momento em que os exemplos foram tirados.
3. **A previsão** dos itens 1, 2 e 3, mesmo que aproximada.

Nos exemplos, podem trocar nomes de pessoas e de filiais por nomes genéricos.
