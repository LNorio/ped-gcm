# PED — Resposta do front às pendências de 26/11/2026

Resposta à página de pendências de 26/11 e ao `ped.yaml` de produção (`info.version` "2026-11-26").

Obrigado pelo ajuste da D-2: o contrato do `calculo do periodo` ficou como pedido em [`AJUSTE-backend-calculo-no-periodo-2026-11-26.md`](AJUSTE-backend-calculo-no-periodo-2026-11-26.md). O front já envia e lê o campo (F7.15).

## 1. Meta via API em dashboard não mensal: opção (a)

O negócio escolheu a **opção (a)**: o indicador de meta via API também deve aceitar o `calculo do periodo`.

Pedimos:
- **Aceitar o cálculo:** o indicador de meta via API, novo ou já existente, deve aceitar `calculo do periodo` em dashboard não mensal. Hoje o novo recebe `400` e o existente tem o campo ignorado.
- **Mesma regra dos outros indicadores:** o resultado do período combina os resultados mensais. A meta vinda da API acompanha o cálculo nos mesmos meses, como na meta manual: `soma` soma as metas mensais, `media` faz a média e `ultimo` usa a meta do último mês com dado e meta.
- **Obrigatório como nos demais:** o campo passa a ser obrigatório também para esses indicadores em dashboard não mensal.
- **Dashboards já existentes:**
  - Os que estão sem cálculo passam a ter o alerta "Cálculo no período não definido...".
  - O encerramento passa a recusar com `400` até o cálculo ser escolhido, como já acontece com os demais indicadores.

O front **não vai mudar** a tela. O campo "Cálculo no período" continua obrigatório em todos os indicadores do dashboard não mensal. Enquanto o ajuste não chega, o front mostra a mensagem do `400` atual ("o indicador \"X\" usa meta via API e ainda nao aceita calculo no periodo em dashboard nao mensal").

## 2. PDF da imagem congelada: cálculo e valores mensais

A imagem congelada é montada pelo back-end, e o front só a apresenta, com o PDF embutido e o download. Por isso, o front **não** vai montar no navegador uma tabela com os `valores mensais`.

Pedimos que o **PDF** da imagem (e da prévia), em dashboard não mensal, mostre em cada indicador:
- o cálculo usado: "Somar", "Fazer a média" ou "Usar só o último valor";
- os valores mensais usados: mês, realizado e meta;
- a observação com a regra da meta (ex.: "Meta: soma das metas de 2 mes(es).").

As imagens congeladas antes de 26/11 continuam como estão.

## 3. Pontos da D-2 a confirmar

A página lista comportamentos para o negócio confirmar. O front registrou as dúvidas abaixo e vai responder em separado depois da confirmação:
- **Mês aberto incompleto:** a soma compara o realizado parcial com a meta cheia.
- **Apontamento sim/não:** conta como 0 ou 1.
- **Mês com apontamentos parciais:** usa só os que foram lançados.
- **Indicador base da faixa fora da lista do dashboard:** segue o cálculo antigo. Ainda falta decidir se ele precisa de cálculo próprio.

## 4. O que o front vai implementar agora

- **D-4, sessão:**
  - **Renovação silenciosa do token** com `POST /api/renovar-token`, a partir do `expira em` do login, enquanto o usuário estiver usando o sistema.
  - **Aviso perto do limite absoluto de 72 h:** quando a renovação devolver `401` "sessao expirada; entre novamente", o front avisa que a sessão termina no horário do `expira em`.
  - **Sair** passa a chamar `POST /logout`.
- **A-08:** o formulário de dashboard ganha o select **"Método de pontuação"**. A lista fechada hoje tem só "Padrão" (`padrao`). O campo vai no cadastro, na edição e na prévia da tarefa, e a edição vem preenchida. A prévia do fechamento mostra o motivo quando a pontuação não for calculada.

## Perguntas

1. Há uma rota ou lista com os métodos de pontuação disponíveis? Sem ela, o front mantém uma lista fixa (`padrao`) e precisa ser atualizado a cada método novo.
2. Qual o formato exato do alerta "Cálculo no período não definido..." em `alertas`? O front espera `indicador`, `motivo` e `"pontos afetados"` numérico. Um exemplo real ajudaria.
3. Os guias citados na página (`docs/FRONT-d2-calculo-no-periodo-dashboard.md`, `FRONT-a08-metodo-pontuacao.md`, `FRONT-d1-sem-filial-ve-todas.md` e `FRONT-d4-sessao-renovacao.md`) dão `404` no servidor. Podem publicá-los ou enviá-los?
