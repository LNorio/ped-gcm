# PED — D-5: dashboard de filial com prévia e imagem só para o administrador (30/11/2026)

Resposta do front às perguntas do item **D-5** da página de pendências ("dashboards de filiais: precisamos entender o problema"). Complementa o item D-5 de [`PENDENCIAS-backend-2026-11-27.md`](PENDENCIAS-backend-2026-11-27.md).

## Resumo

O negócio precisa de **dashboards de filial**: dashboards ligados só à filial, sem nenhum colaborador.

- **Imagem:** o encerramento gera **uma imagem por filial**, sem colaborador. É o que o back-end já faz hoje com `"tipo de vinculo": "filiais"`.
- **Prévia:** segue o mesmo modelo, uma imagem por filial.
- **Visualização:** por enquanto, a prévia, as imagens congeladas e os PDFs desses dashboards são vistos **só pelo perfil Administrador**. Isso é novo e muda o contrato.

**Exemplo do negócio** (o tema sigiloso é só ilustração): um dashboard com dados financeiros da filial, como folha de salários e outras informações reservadas. A diretoria acompanha esse resultado. Nenhum colaborador pode ser ligado à imagem, e as informações não podem chegar a quem não é administrador.

## Respostas às perguntas do D-5

**1. O que o usuário tenta fazer e não consegue?**
Ele quer cadastrar um dashboard cujo resultado pertence à filial e não a pessoas, e quer que só a diretoria veja a prévia e as imagens. Hoje há dois problemas:

- **Visibilidade.** Qualquer Validador vê a prévia, as imagens congeladas, os PDFs e a exportação ZIP de todos os dashboards. Não há como restringir um dashboard ao Administrador.
- **Leitura do vínculo "Filiais" no front.** O formulário do front ainda segue o documento de requisitos antigo (uma imagem por colaborador da filial, mais "Filial (sem colaborador vinculado)"). Ele mostra quantos colaboradores cada filial tem e soma esses colaboradores no total de imagens. O back-end gera uma imagem por filial. O front vai se alinhar ao back-end (ver "O que muda no front").

**2. Falta a opção "todas as filiais", inclusive as futuras?**
Não é necessária agora. O formulário já tem "Selecionar todas" para as filiais existentes. Filiais novas entram editando o dashboard. Se o negócio pedir "todas, inclusive as futuras", combinamos depois.

**3. Indicadores que só fazem sentido para colaborador podem entrar por engano?**
O front já impede que dado externo por **Colaborador** ou por **Zona de venda** entre em dashboard por filiais (RF-53, "Dado externo por Colaborador não é aceito em dashboard por filiais"). Pedimos que o back-end aplique a mesma regra no `POST`/`PUT /api/ped/dashboards`, com `400`, para cobrir chamadas fora da tela.

**4. A imagem ou o PDF da filial precisa de outro formato?**
O formato atual serve, desde que a imagem identifique a filial (código e nome) e não traga colaborador nem cargo. Não precisa do texto "Filial (sem colaborador vinculado)". Basta o bloco `unidade` com `"tipo": "filial"`, `filial { codigo, nome }` e `colaborador: null`. O PDF deve seguir o mesmo modelo.

**5. O modelo de hoje já está correto?**
O modelo das **imagens** está correto (uma por filial). Falta a **restrição de visualização ao Administrador**, descrita abaixo.

## O que precisa mudar no back-end

### 1. Regra de acesso

Para dashboards com `"tipo de vinculo": "filiais"`, só o perfil **Administrador** pode:

| Rota | Comportamento para Validador e Preenchedor |
| --- | --- |
| `GET /api/ped/fechamentos` | O fechamento desses dashboards não aparece na lista |
| `GET /api/ped/fechamentos/{id}/previa` | `403` |
| `POST /api/ped/fechamentos/{id}/encerrar` | `403` |
| `GET /api/ped/imagens` (consulta retroativa) | As imagens desses dashboards não aparecem |
| Detalhe, PDF e exportação ZIP das imagens | `403` |
| `GET /api/ped/inicio` | Nada desses fechamentos e imagens em avisos, resumos, períodos em aberto e últimas alterações |
| `GET /api/ped/alertas` | Nenhum alerta que revele dados desses fechamentos |

Mensagem sugerida para o `403`: `"acesso restrito ao administrador"`.

A regra vale também para imagens já congeladas de dashboards por filiais.

### 2. Campo que indica a restrição

**Decisão do negócio:** a regra fica **no back-end**. O back-end decide quais dashboards são restritos e informa o resultado. O front não calcula a restrição e não tem campo para escolhê-la no cadastro.

Pedimos o campo no dashboard (lista e detalhe) e no fechamento (lista), para o front mostrar a etiqueta "Restrito ao administrador":

```json
{
  "id": 12,
  "nome": "Resultado financeiro por filial",
  "tipo de vinculo": "filiais",
  "acesso restrito": true
}
```

`"acesso restrito"` vale `true` em dashboards por filiais e `false` nos demais. Se a regra mudar no futuro, ela muda só no back-end: o front continua lendo o mesmo campo.

### 3. Cadastro do dashboard

**Decisão do negócio:** o **Validador continua cadastrando e editando** dashboards por filiais, como hoje. O cadastro não mostra resultado. Ele só não vê a prévia, as imagens, os PDFs e o ZIP desses dashboards, nem encerra os fechamentos deles. O `POST` e o `PUT /api/ped/dashboards` não mudam de permissão.

### 4. Validação dos indicadores

Ver a resposta 3 acima: `400` quando um indicador com dado externo por Colaborador ou por Zona de venda entra em dashboard por filiais.

## O que muda no front

O front implementa depois que o contrato estiver no Swagger. Os testes são escritos antes, em TDD.

1. **Formulário de dashboard, vínculo "Filiais":**
   - O subtexto passa a ser "Gera uma imagem por filial, sem colaborador".
   - A lista deixa de mostrar quantos colaboradores cada filial tem.
   - O resumo das imagens conta **uma imagem por filial escolhida**.
   - Um aviso informa que a prévia e as imagens ficam visíveis só para administradores.
2. **Listas de dashboards e fechamentos:** a etiqueta "Restrito ao administrador", lida de `"acesso restrito"`. O front não repete a regra no código.
3. **Fechamentos, prévia, encerramento e consulta de imagens:** o front confia no filtro do back-end. Para o Validador, um link direto ou uma resposta `403` mostra "Acesso restrito ao administrador", sem tela quebrada.
4. **Imagem e PDF da filial:** o front já mostra imagens com `unidade.tipo = "filial"` sem colaborador. Nada muda além de conferir com um exemplo real.
5. **Documento de requisitos:** o RF-50 será atualizado de "uma imagem por colaborador da filial" para "uma imagem por filial, sem colaborador".

## Perguntas

1. Confirmam o campo `"acesso restrito"` no dashboard e no fechamento, com o nome e o formato acima?
2. Há dashboards por filiais já cadastrados ou encerrados em produção? Eles passam a ser restritos assim que a regra for publicada?
3. O registro de acessos da D-4 cobre a abertura de imagens e PDFs desses dashboards? Isso ajudaria se a diretoria pedir quem viu o quê.
4. Qual é a previsão? O front prepara os testes assim que o formato estiver confirmado.
