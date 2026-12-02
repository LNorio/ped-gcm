# PED — O que ainda falta do back-end (01/12/2026)

Levantamento do front de 01/12/2026. **Este documento substitui o [`PENDENCIAS-backend-2026-11-27.md`](PENDENCIAS-backend-2026-11-27.md) como lista do que falta.** Os documentos anteriores continuam valendo como histórico e para o contexto completo de cada item.

> **Atualizado em 01/12/2026 com as respostas do back-end.** O back-end respondeu no mesmo dia, na seção "Respostas ao levantamento do front de 01/12/2026" da página de pendências de produção; os itens 1 e 4 foram respondidos, o 2 passou a aguardar o negócio e o 3 ficou reduzido a um texto.

A base é o Swagger de **produção** (`ped.yaml`, `info.version` "2026-11-30d"; `premiacoes.yaml` "2026-11-30"), a página de pendências do back-end de 30/11/2026, as respostas de 01/12/2026 nessa mesma página e o guia `FRONT-resposta-pendencias-2026-11-27`, publicado em `/api-docs/guias/`. O Swagger não mudou com as respostas de 01/12. O front já se adequou a tudo o que está nesse Swagger (ver "Recebido desde o último documento").

O documento [`RESPOSTA-D5-dashboard-de-filial-2026-11-30.md`](RESPOSTA-D5-dashboard-de-filial-2026-11-30.md) foi respondido pelo próprio Swagger. A confirmação do deploy veio em 01/12 (ver "Respondido em 01/12").

## Resumo

### Itens técnicos

| # | Item | O que falta do back-end | O que fica bloqueado no front | Prioridade |
| --- | --- | --- | --- | --- |
| 3 | Página de pendências: texto da D-2 | Corrigir "Falta a tela no front" na linha da D-2 do resumo | Leitura errada do que falta em cada lado | Baixa |
| 5 | Composição do DRG | Endpoint do outro sistema (EBITDA, ISV) | Prévia e PDF sem a composição; o negócio não deve encerrar períodos | Alta |
| 6 | F6.14\* — meta via API de ponta a ponta | Uma fonte SOAP real e o executor ligado | Estados `ok`/`erro` e `filiais sem meta` não validáveis | Média |
| 7 | A-11 — colaborador ↔ zona de venda e coleta | Coleta por Colaborador e Zona (decidido, futuro) | Dados externos dessas referências sem realizado | Baixa |
| 8 | F12.5 — link e status da tarefa no Bitrix24 | Retomar o item (em espera) e escolher A ou B | Só o número da tarefa, sem link nem status | Baixa |

### Em espera (não é pendência do back-end)

| # | Item | Do que depende | O que fica sem validar no front | Prioridade |
| --- | --- | --- | --- | --- |
| 2 | D-2 — exemplos reais do cálculo no período | O negócio criar um dashboard não mensal | O cálculo no período de ponta a ponta com dados reais | Baixa |

### Decisões do negócio

| # | Item | Quem decide | Situação |
| --- | --- | --- | --- |
| D-2 | Pontos do cálculo no período | Negócio | Aberta. O back mantém o comportamento descrito na página |
| D-3 | Desempenho, volume e disponibilidade | Negócio e infraestrutura | Aberta. Só há limites por minuto |
| D-5 | Registro de quem abriu imagens e PDFs restritos | Diretoria | Não existe hoje; só entra se a diretoria pedir |
| D-5 | Esconder do Validador o cadastro dos dashboards restritos | Negócio | Hoje o Validador vê nome, histórico e faixas; esconder seria decisão nova |
| A-08 | Métodos de pontuação novos | Negócio, por dashboard | Sob demanda; hoje só `padrao` |

### O que o front vai fazer

| Item | O que o front faz | Situação |
| --- | --- | --- |
| A-20 — tipos no acesso do Admin | Enviar o JSON de `GET /api/ped/acesso` do usuário do caso "Departamento Pessoal", com o `perfil` | Pendente |
| Prévia nova | Gerar uma prévia nova para validar `resumo."progresso por filial"` e o aviso único em `resumo.avisos` | Pendente |
| D-5 com dados reais | Ler com o próprio token as rotas indicadas pelo back-end (ver item 1) e conferir a etiqueta, o `403` e a imagem e o PDF do dashboard "teste" | Conferência pendente |

---

## Pendências técnicas

### 2. D-2 — exemplos reais do cálculo no período (em espera)

**Situação.** O contrato está no ar e o front já envia e mostra o `calculo do periodo`, inclusive em indicador de meta via API. O back-end confirmou em 01/12 que o exemplo depende de dado real: os dois dashboards de produção são mensais. Só existirá quando o negócio criar um dashboard não mensal.

**Não é pendência do back-end.** Fica como item de espera. Quando o dashboard existir, o front lê com o próprio token:

- `GET /api/ped/dashboards/{id}` com `calculo do periodo` em cada indicador;
- `GET /api/ped/fechamentos/{id}/previa` desse dashboard, com `valores mensais`;
- se houver, um dashboard não mensal antigo com o alerta "Cálculo no período não definido".

### 3. Página de pendências: texto da D-2

A página corrigiu o texto da D-5 ("no ar desde 30/11/2026"). Resta um ponto:

- **D-2:** a linha do resumo ainda diz "Falta a tela no front". A tela existe desde 26/11 (campo "Cálculo no período" no dashboard).

### 5. Composição do DRG

**Situação.** Depende de outro sistema criar o endpoint do EBITDA e do ISV. Sem previsão.

**O que o front faz.** Mostra o aviso uma vez e segue a recomendação da página: **não encerrar períodos** enquanto a composição não existir.

**Pergunta.** Há previsão do outro sistema? Assim que houver, avisem para validarmos a prévia e o PDF com a composição antes de liberar encerramentos.

### 6. F6.14\* — meta via API de ponta a ponta

**Situação.** O executor está desligado de propósito, e não há fonte SOAP real de meta via API (a que existe é de teste).

**Impacto no front.** É a única atividade pendente da fase de Indicadores e só fecha com o resultado real de uma consulta (`ok`, `erro`, "Última consulta" e `filiais sem meta`).

**Pedido.** Quando houver uma fonte SOAP real, avisem antes de ligar o executor, para o front acompanhar a simulação e a primeira consulta.

### 7. A-11 — vínculo colaborador ↔ zona de venda e coleta

**Situação.** Decidido para o futuro, sem data. Nada a fazer agora.

**O que o front faz.** Mantém "sem coleta ainda" para Colaborador e Zona. Em dashboards de filiais, o front e o back já recusam dado externo dessas referências.

### 8. F12.5 — link e status da tarefa no Bitrix24

**Situação.** Em espera.

**Quando retomar.** O front prefere a **opção B** (`link` pronto na `tarefa bitrix`), com `status bitrix` vindo do comando de sincronização agendado.

---

## Decisões do negócio que podem envolver o back-end

### D-2. Pontos do cálculo no período a confirmar

Sem mudança desde 27/11. O back-end mantém:

1. **Mês aberto incompleto:** a soma compara o realizado parcial com a meta cheia.
2. **Apontamento sim/não:** conta como 0 ou 1.
3. **Mês com apontamentos parciais:** usa só os que foram lançados.
4. **Indicador base da faixa fora da lista do dashboard:** segue o cálculo antigo. Falta decidir se ele precisa de cálculo próprio.

### D-3. Desempenho, volume e disponibilidade

Sem mudança. O teste de carga do front continua sem limites de referência.

### D-5. Pontos que ficaram para o negócio

1. **Registro de leituras.** O registro de acessos cobre só login, logout, falha de login e renovação. Se a diretoria quiser saber quem abriu cada imagem ou PDF restrito, isso é um pedido novo.
2. **Cadastro visível ao Validador.** O Validador continua vendo nome, histórico, tarefas e faixas dos dashboards restritos, sem o resultado. O front segue assim. Esconder também o cadastro seria decisão nova.

### A-08. Métodos de pontuação novos

Cada método novo depende da especificação do negócio por dashboard. O front já lê a lista de `GET /api/ped/metodos-pontuacao`, então um método novo aparece no formulário sem mudança no front.

---

## Recebido desde o último documento

Não precisam de resposta. O front já usa estes itens.

| Item | O que veio | No front |
| --- | --- | --- |
| D-5 — contrato | `"acesso restrito"` no dashboard e na lista de fechamentos; `403` `"acesso restrito ao administrador"`; listas, Início e Preenchimento sem os restritos; só o admin tira o vínculo `filiais`; `400` para dado externo por Colaborador ou Zona | F7.17: etiqueta, mensagem do `403`, uma imagem por filial e bloqueio da troca de vínculo para o Validador |
| A-08 — rota dos métodos | `GET /api/ped/metodos-pontuacao`; `metodo de pontuacao` nunca vem `null` | F7.16: o formulário lê a rota; se ela falhar ou vier sem método disponível, usa `padrao` |
| D-2 — meta via API | `calculo do periodo` aceito e obrigatório também na meta via API em dashboard não mensal | O formulário já exigia o cálculo de todos os indicadores |
| D-2 — PDF | PDF da imagem e da prévia com o cálculo, a observação da meta e os valores mensais; páginas variáveis | O front não presume o número de páginas |
| D-2 — formato do alerta | `{indicador, motivo, "pontos afetados"}`, com `pontos afetados` sempre numérico | Mantido |
| D-4 — orientações | `429` com `Retry-After`; uma renovação por vez; token novo compartilhado entre abas; renovar ao voltar | F2.16: sessão compartilhada entre abas (sem `localStorage`), renovação ao voltar à aba, uma por vez, com tempo limite |
| Guias `FRONT-*.md` | Publicados em `/api-docs/guias/` | Lidos; o `FRONT-d2-periodicidade-agregacao` foi ignorado por estar substituído |
| Erros e tipos | `mensagem` também nos erros nativos do Laravel; `id bitrix` como texto | O front já lia `mensagem` e aceita o número da tarefa como texto ou número |

### Respondido em 01/12

| # | Item | Resposta do back-end | No front |
| --- | --- | --- | --- |
| 1 | D-5 — deploy dos dashboards de filial | Em produção desde 30/11/2026 (deploy 27). Só o dashboard "teste" (em construção) é por filiais; nenhum uso real afetado. Em vez de enviar exemplos, orientam ler com o próprio token | Vai ler as rotas abaixo e conferir; conferência pendente |
| 3 (parte) | Texto da D-5 na página | Corrigido para "no ar desde 30/11/2026" | — |
| 3 (parte) | Qual texto vale | Vale o Swagger e a página. O `400` "meta via API ainda não aceita cálculo no período" não vale mais. Os guias `FRONT-*.md` são só histórico | Já seguia o Swagger |
| 4 | Servidor de desenvolvimento | Voltou (tinha sido desligado). Sobe sozinho quando a máquina liga; pode ficar fora se a máquina estiver desligada | Confirmado em 01/12: responde e serve o mesmo `ped.yaml` de produção |

### 1. D-5 — o que o front vai ler

Com o próprio token, em produção:

- `GET /api/ped/dashboards`: o "teste" com `"acesso restrito": true`;
- `GET /api/ped/fechamentos` como admin: a linha restrita;
- `GET /api/ped/fechamentos/{id}/previa` do "teste": o bloco `unidade` com `"tipo": "filial"`;
- o `403` da prévia para o Validador, que devolve `{"mensagem": "acesso restrito ao administrador"}`.

O que o front já faz e vai conferir com esses dados:

- mostra a etiqueta "Restrito ao administrador" nas listas de dashboards e de fechamentos, lida de `"acesso restrito"`, sem repetir a regra no front;
- mostra o `403` `"acesso restrito ao administrador"` como "Acesso restrito ao administrador", sem tirar o usuário da sessão;
- no formulário, o vínculo Filiais conta uma imagem por filial e avisa que só administradores veem a prévia e as imagens;
- na edição de um dashboard de filiais, o Validador não consegue trocar o vínculo para outro tipo (o `403` do `PUT` também é tratado).

---

## Como responder

Falta pouco do back-end. Pedimos só:

1. **O texto da D-2 na página:** trocar "Falta a tela no front" na linha do resumo (item 3).
2. **A previsão da composição do DRG**, mesmo que aproximada (item 5).
3. **Um aviso antes de ligar o executor** da F6.14\*, quando houver fonte SOAP real (item 6).

O item 2 não precisa de resposta: o front lê os exemplos quando o negócio criar um dashboard não mensal.
