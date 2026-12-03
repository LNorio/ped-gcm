# PED — Proposta: arquivos anexos no cadastro de dado externo

Proposta do front de 03/12/2026, para o cadastro de dados externos (`/api/ped/dados-externos-cadastro`).
**Precisa de mudança no back-end:** o `POST` de cadastro passa a aceitar `multipart/form-data`, a listagem ganha o
campo `anexos` e há uma rota nova para baixar cada anexo. Sem arquivos, o `POST` continua exatamente como hoje (JSON).

O front já está pronto para este contrato (requisito F5.23). Enquanto o back-end não o publicar, o cadastro sem
arquivos funciona normalmente; o cadastro com arquivos vai receber o erro que o back-end devolver hoje para um corpo
multipart, e a lista mostra os dados sem anexos (a chave `anexos` ausente é tratada como lista vazia).

## Motivação

Pedido do usuário em 03/12/2026:

> "No cadastro de um novo dado externo, deixe um local para colocar arquivos. Os únicos tipos aceitos são jpeg, jpg,
> svg, pdf e png. Pode ser possível incluir mais de um arquivo, no máximo 5 arquivos de 20 MB."

Quem pede a construção de um dado externo à TI (Validador e Preenchedor) muitas vezes tem um layout, uma tela do
sistema de origem ou um relatório que explica de onde vem o número. Hoje só é possível descrever isso em texto
(`campo calculo` e `observacao`). Com os anexos, a TI recebe o material junto com o pedido.

**Alteração de 03/12/2026:** por decisão do usuário ("barrar arquivos svg para serem inseridos"), o SVG deixou de ser
aceito. Os tipos aceitos passam a ser só JPEG, JPG, PNG e PDF (ver "Segurança do conteúdo").

## Regras

| Regra | Valor |
| --- | --- |
| Tipos aceitos | `.jpeg`, `.jpg`, `.png` e `.pdf` (`image/jpeg`, `image/png`, `application/pdf`). SVG **não** é aceito |
| Tamanho máximo | 20 MB por arquivo (20 × 1024 × 1024 = 20.971.520 bytes; exatamente 20 MB é aceito) |
| Quantidade | De 0 a 5 arquivos por cadastro |
| Obrigatoriedade | Opcional |
| Quem pode anexar | Todos os perfis que podem cadastrar (Admin, Validador e Preenchedor) |
| Quando | Somente no cadastro (`POST`). Não há, por enquanto, inclusão nem exclusão de anexos depois |

O front já valida tipo (pela extensão), tamanho e quantidade antes de enviar, mas **o back-end precisa repetir a
validação**: o front não é barreira de segurança.

## Cadastro: `POST /api/ped/dados-externos-cadastro`

### Sem arquivos (sem mudança)

`Content-Type: application/json`, com o mesmo corpo de hoje:

```json
{
  "nome": "Faturamento líquido",
  "id tipo": 1,
  "sistema de origem": "senior_erp",
  "tipo de valor": "numeral",
  "referencia": "filial",
  "coleta": "dia do mes",
  "dia da coleta": 15,
  "sentido do calculo": "soma",
  "janela retroativa": 3,
  "comentarios": null,
  "campo calculo": "Soma do valor líquido.",
  "identificador": "FATURAMENTO",
  "observacao": null
}
```

### Com arquivos (novo)

`Content-Type: multipart/form-data; boundary=...` (definido pelo navegador), com os campos:

| Campo | Conteúdo |
| --- | --- |
| `dados` | Texto com **o mesmo JSON** do cadastro sem arquivos (`JSON.stringify` do corpo acima) |
| `arquivos[]` | Um campo por arquivo, na ordem escolhida pelo usuário, com o nome original do arquivo |

Exemplo (simplificado):

```text
------boundary
Content-Disposition: form-data; name="dados"

{"nome":"Faturamento líquido","id tipo":1, ... ,"observacao":"Ver o layout anexo."}
------boundary
Content-Disposition: form-data; name="arquivos[]"; filename="layout.pdf"
Content-Type: application/pdf

<binário>
------boundary
Content-Disposition: form-data; name="arquivos[]"; filename="tela.png"
Content-Type: image/png

<binário>
------boundary--
```

Em PHP, `dados` chega em `$_POST['dados']` (aplicar `json_decode`) e os arquivos em `$_FILES['arquivos']`. As
regras do cadastro (campos obrigatórios por perfil, identificador, tarefa da TI) continuam as mesmas; os anexos só se
somam a elas.

A **resposta** de sucesso é a mesma de hoje (`201` com o dado e a `tarefa`), de preferência já com o campo `anexos`
do dado criado (ver "Listagem").

### Gravação

- O cadastro e os anexos devem ser gravados de forma **atômica**: se algum arquivo for recusado, nada é gravado (nem o
  dado, nem a tarefa, nem os outros arquivos).
- Guardar o arquivo fora da pasta pública do servidor web, com um nome interno gerado pelo back-end (ex.: UUID), e
  registrar em tabela o nome original, o tamanho, o tipo, a data e quem enviou. Nunca usar o nome enviado pelo usuário
  como caminho no disco.

### Validação no servidor e erros

Os erros seguem o padrão da API: JSON `{ "mensagem": "..." }`. O front mostra a `mensagem` como veio, então ela deve
estar em português e dizer qual arquivo foi recusado.

| Status | Quando | Exemplo de `mensagem` |
| --- | --- | --- |
| `400` | Tipo não aceito (pela extensão **e** pelo conteúdo real); `dados` ausente ou com JSON inválido; arquivo vazio ou corrompido | "Tipo de arquivo não aceito: planilha.xlsx. Envie arquivos JPEG, JPG, PNG ou PDF." |
| `413` | Arquivo acima de 20 MB ou requisição acima do limite total | "layout.pdf tem mais de 20 MB." |
| `422` | Mais de 5 arquivos | "Envie no máximo 5 arquivos." |
| `401` / `403` | Como hoje | — |

Observação sobre o `413`: quando o limite estourado é o do PHP ou do servidor web, a requisição é recusada antes de
chegar ao código da API e a resposta costuma vir em HTML. O front trata isso com uma mensagem genérica, mas o ideal é
que o back-end configure os limites com folga (abaixo) e faça a checagem de 20 MB no próprio código, devolvendo o JSON.

### Limites do servidor (lembrete)

Cinco arquivos de 20 MB somam 100 MB, mais o JSON e o overhead do multipart. Ajustar para cerca de **100 MB** (com uma
pequena folga):

- PHP: `upload_max_filesize = 20M`, `post_max_size = 105M` (ou um pouco mais), `max_file_uploads >= 5`; conferir
  `max_execution_time`/`max_input_time` para conexões lentas;
- servidor web: `client_max_body_size` (nginx) ou `LimitRequestBody` (Apache) compatível;
- proxy reverso ou balanceador, se houver, com o mesmo limite.

## Listagem: campo `anexos`

`GET /api/ped/dados-externos-cadastro` passa a trazer, em cada dado, a lista `anexos`, para **todos os perfis que
veem o dado** (não só o Admin):

```json
{
  "id": 1,
  "nome": "Faturamento líquido",
  "anexos": [
    {
      "id": 7,
      "nome": "layout.pdf",
      "tamanho": 123456,
      "tipo": "application/pdf",
      "enviado em": "2026-12-03T10:00:00-03:00",
      "enviado por": "Fulano"
    }
  ]
}
```

| Chave | Tipo | Observação |
| --- | --- | --- |
| `id` | número | Id do anexo (usado no download) |
| `nome` | texto | Nome original do arquivo |
| `tamanho` | número | Bytes |
| `tipo` | texto | Tipo MIME detectado pelo back-end |
| `enviado em` | texto (data e hora) | Mesmo formato das outras datas da API |
| `enviado por` | texto | Nome de quem enviou |

Sem anexos, `"anexos": []`. A leitura no front é tolerante: chave ausente vira lista vazia, item sem `id` numérico ou
sem `nome` é ignorado e os demais campos fora do formato viram "não informado", sem rejeitar a listagem.

## Download: `GET /api/ped/dados-externos-cadastro/{id}/anexos/{idAnexo}`

- Devolve o arquivo com o `Content-Type` do tipo detectado e
  `Content-Disposition: attachment; filename="layout.pdf"; filename*=UTF-8''layout.pdf` (o `filename*` preserva
  acentos). Sem nome no cabeçalho, o front usa o nome da listagem ou `anexo-{idAnexo}`.
- CORS: expor o cabeçalho (`Access-Control-Expose-Headers: Content-Disposition`), como já foi feito para os PDFs das
  imagens.
- Acesso: o mesmo de quem vê o dado na listagem (Admin, Validador e Preenchedor). `401` sem sessão; `403` sem acesso;
  `404` (`{ "mensagem": "..." }`) quando o dado ou o anexo não existe, ou quando o anexo não pertence ao dado `{id}`.

## Segurança do conteúdo

- **SVG barrado.** O SVG foi barrado por decisão do usuário em 03/12/2026. O servidor deve recusá-lo com `400`, assim
  como qualquer outro tipo fora da lista (JPEG, JPG, PNG e PDF).
- **Não confiar só na extensão nem no `Content-Type` enviado pelo navegador:** conferir o conteúdo real (assinatura do
  arquivo: `%PDF-` para PDF, `PNG` para PNG, `ÿØÿ` para JPEG, por exemplo com `finfo`). Extensão e
  conteúdo divergentes, ou conteúdo de outro tipo (um SVG renomeado para `.png`, por exemplo) → `400`.
- Servir o download sempre como `attachment` e com `X-Content-Type-Options: nosniff`.
- Nome original só para exibição e para o `Content-Disposition` (removendo caracteres de controle, barras e aspas).

## Tarefa do Bitrix (pedido à TI)

Quando o cadastro gera uma tarefa para a TI (Validador e Preenchedor), **anexar os arquivos à tarefa do Bitrix**, para
que a TI receba o material junto com o pedido. Se o envio dos anexos ao Bitrix falhar, a tarefa deve ser criada mesmo
assim (com uma observação de que há anexos no PED), sem desfazer o cadastro.

## Exclusão do dado externo

Ao excluir um dado externo (`DELETE /api/ped/dados-externos-cadastro/{id}`), excluir também os registros e os arquivos
dos anexos no disco. Quando a exclusão for recusada (dado que compõe indicador), nada muda.

## Dúvidas em aberto para o back-end

1. O nome do campo `arquivos[]` serve, ou o back-end prefere outro (ex.: `arquivos`)? E `dados` como texto JSON é
   aceitável, ou preferem os campos do cadastro um a um no multipart?
2. A resposta do `POST` com arquivos já vai trazer `anexos` no dado criado?
3. Onde os arquivos ficam guardados (disco do servidor, storage externo) e há política de retenção ou backup?
4. É possível anexar os arquivos à tarefa do Bitrix na criação, ou só depois (o que muda o fluxo de "aguardando envio")?
5. Haverá, no futuro, inclusão ou exclusão de anexos em um dado já cadastrado? Se sim, com quais permissões?
6. Os limites do PHP e do servidor web podem ser ajustados para ~100 MB no ambiente de produção? Há proxy com limite
   menor?
7. Para o `413` disparado antes da API (limite do PHP/servidor), é possível devolver JSON com `mensagem`?
