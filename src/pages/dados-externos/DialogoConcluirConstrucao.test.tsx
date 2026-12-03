import { render, screen, within } from '@testing-library/react'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'
import { describe, expect, it, vi } from 'vitest'
import { paraDadoExterno } from '../../services/adaptadores'
import {
  DADO_DEVOLUCOES_API,
  identificadoresColeta,
  variaveisIntegracao,
  variaveisIntegracaoSemExemplo,
} from '../../test/dadosExternosFalsos'
import type { ErroIntegracao, VariavelIntegracao } from '../../types/dominio'
import { MODELO_JSON_ENTRADA, MODELO_JSON_SAIDA } from '../../utils/integracao/modelos'
import {
  type DadosConclusaoConstrucao,
  DialogoConcluirConstrucao,
  type DialogoConcluirConstrucaoProps,
} from './DialogoConcluirConstrucao'

/** Dado em construção com janela retroativa 1 (mesesRetro 1). */
const DEVOLUCOES = paraDadoExterno(DADO_DEVOLUCOES_API)
/** Mesmo dado com 3 meses retroativos e coleta no dia 20 (exemplos do documento). */
const DEVOLUCOES_3_MESES = paraDadoExterno({ ...DADO_DEVOLUCOES_API, 'janela retroativa': 3, 'dia da coleta': 20 })
/** Data fixa da prévia: período 10/2026. */
const HOJE = new Date(2026, 9, 15)
const URL_VALIDA = 'https://api.exemplo.com/devolucoes'
/** Saída sem mapeamento (11/11/2026): o que falta não cita mais "campo da filial" / "campo do valor". */
const FALTA_TUDO = 'falta: identificador, URL válida, JSON de saída válido, JSON de entrada válido'
/** Rótulos das listas do mapeamento que deixaram de existir (saída sem mapeamento, 11/11/2026). */
const ROTULOS_MAPEAMENTO = ['Campo da filial', 'Campo do valor', 'Campo da meta', 'Campo da competência']
/** Saída com competência e campos de vários tipos (saída por "chave: tipo", 11/11/2026). */
const SAIDA_COMPLETA = '{ "codemp": "string", "codfil": "string", "vlrLiq": "number", "datCpt": "date", "ativo": "boolean" }'
const FORMATO_ANTIGO = 'Formato antigo (lista). Reescreva a saída como { "campo": "tipo" }.'
const TUDO_PREENCHIDO = 'Todos os campos obrigatórios preenchidos'
const AVISO_FILIAL = '%filial% não tem valor numa consulta que traz todas as filiais; use %empresas%.'
const SEM_FORMATO_SOAP = 'A entrada deve ter "operacao" e "parametros" (ou "chamadas")'

/**
 * Entrada SOAP `{ operacao, parametros }` (alteração de 11/11/2026 — executor das integrações,
 * `FRONT-meta-via-api-fase2.md`, seção 2.1): os caminhos dos cálculos e dos erros passam a ser
 * `parametros.<campo>`.
 */
function soap(parametros: Record<string, unknown>): string {
  return JSON.stringify({ operacao: 'Consulta', parametros })
}

/**
 * Os testes usam por padrão as variáveis **sem exemplo** (`variaveisIntegracaoSemExemplo`): a prévia local
 * usa os valores calculados do dado e de `hoje`. Os exemplos vindos da API (alteração de 09/11/2026)
 * têm o seu próprio bloco abaixo.
 */
describe('F5.7 — DialogoConcluirConstrucao (Admin registra a integração e conclui a construção — RF-28)', () => {
  function renderizar(props: Partial<DialogoConcluirConstrucaoProps> = {}) {
    const onConfirmar = props.onConfirmar ?? vi.fn<(dados: DadosConclusaoConstrucao) => void>()
    const onCancelar = props.onCancelar ?? vi.fn()
    const montar = (extra: Partial<DialogoConcluirConstrucaoProps> = {}) => (
      <DialogoConcluirConstrucao
        dado={props.dado === undefined ? DEVOLUCOES : props.dado}
        identificadores={props.identificadores ?? identificadoresColeta()}
        variaveis={props.variaveis ?? variaveisIntegracaoSemExemplo()}
        carregandoVariaveis={props.carregandoVariaveis ?? false}
        erroVariaveis={props.erroVariaveis ?? null}
        concluindo={props.concluindo ?? false}
        erro={props.erro ?? null}
        errosCampos={props.errosCampos ?? []}
        hoje={props.hoje ?? HOJE}
        onConfirmar={onConfirmar}
        onCancelar={onCancelar}
        {...extra}
      />
    )
    const utils = render(montar())
    return { ...utils, onConfirmar, onCancelar, rerenderizar: (extra: Partial<DialogoConcluirConstrucaoProps>) => utils.rerender(montar(extra)) }
  }

  const dialogo = () => screen.getByRole('dialog', { name: 'Concluir construção' })
  const identificador = () => within(dialogo()).getByLabelText('Identificador da consulta') as HTMLInputElement
  const url = () => within(dialogo()).getByLabelText('URL') as HTMLInputElement
  const saida = () => within(dialogo()).getByLabelText('Parâmetros de saída') as HTMLTextAreaElement
  const entrada = () => within(dialogo()).getByLabelText('Parâmetros de entrada') as HTMLTextAreaElement
  const concluir = () => within(dialogo()).getByRole('button', { name: 'Concluir e ativar' })
  const validacaoSaida = () => within(dialogo()).queryByRole('status', { name: 'Validação dos parâmetros de saída' })
  const validacaoEntrada = () => within(dialogo()).queryByRole('status', { name: 'Validação dos parâmetros de entrada' })
  const textoDe = (elemento: HTMLElement | null) => elemento?.textContent?.trim() ?? ''
  const variaveisDisponiveis = () => within(dialogo()).getByRole('group', { name: 'Variáveis disponíveis' })
  const botaoVariavel = (nome: string) => within(variaveisDisponiveis()).getByRole('button', { name: new RegExp(`%${nome}%`) })
  const operadores = () => within(dialogo()).getByRole('group', { name: 'Operadores' })

  /**
   * Posiciona o cursor (ou seleciona um trecho) na caixa como o usuário faz: clique no ponto `inicio`
   * e, com `fim`, arrasta até `fim`.
   */
  async function posicionarCursor(user: Usuario, campo: HTMLElement, inicio: number, fim = inicio) {
    if (fim === inicio) {
      await user.pointer({ target: campo, offset: inicio, keys: '[MouseLeft]' })
      return
    }
    await user.pointer([{ target: campo, offset: inicio, keys: '[MouseLeft>]' }, { offset: fim }, { keys: '[/MouseLeft]' }])
  }

  async function substituir(user: Usuario, campo: HTMLElement, texto: string) {
    await user.clear(campo)
    if (texto !== '') await colar(user, campo, texto)
  }

  /**
   * Preenche URL, saída (modelo) e entrada válidas (o identificador fica a cargo de cada teste). Sem
   * mapeamento desde 11/11/2026.
   */
  async function preencherIntegracao(user: Usuario) {
    await colar(user, url(), URL_VALIDA)
    await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de saída' }))
    await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' }))
  }

  it('com dado null não renderiza nada', () => {
    renderizar({ dado: null })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  describe('campos', () => {
    it('abre "Concluir construção" citando o dado, com os quatro campos obrigatórios vazios, nesta ordem, com asterisco e limites do back-end; sem validação exibida e o botão desabilitado com tudo faltando', () => {
      renderizar()

      expect(dialogo()).toHaveTextContent('Devoluções de venda')
      const campos = [identificador(), url(), saida(), entrada()]
      const rotulos = ['Identificador da consulta', 'URL', 'Parâmetros de saída', 'Parâmetros de entrada']
      campos.forEach((campo, i) => {
        expect(campo).toHaveAttribute('aria-required', 'true')
        expect(campo).toHaveValue('')
        expect(campo.labels?.[0]?.textContent).toBe(`${rotulos[i]} *`)
        if (i > 0) expect(campos[i - 1].compareDocumentPosition(campo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      })
      expect(saida().tagName).toBe('TEXTAREA')
      expect(entrada().tagName).toBe('TEXTAREA')
      expect(within(dialogo()).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
      // Limites do back-end no próprio campo.
      expect(identificador()).toHaveAttribute('maxLength', '60')
      expect(url()).toHaveAttribute('maxLength', '500')
      // Com os campos vazios, nada aparece nas validações em tempo real.
      expect(textoDe(validacaoSaida())).toBe('')
      expect(textoDe(validacaoEntrada())).toBe('')
      expect(concluir()).toBeDisabled()
      expect(within(dialogo()).getByText(FALTA_TUDO)).toBeInTheDocument()
      expect(concluir()).toHaveAccessibleDescription(FALTA_TUDO)
    })

    it('"Inserir modelo de saída" gera { "codigo_filial": "string", "quantidade": "number", "data": "date" }, válido; "Inserir modelo de entrada" preenche o modelo da entrada', async () => {
      const user = usuarioRapido()
      renderizar()

      await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de saída' }))
      expect(saida()).toHaveValue(MODELO_JSON_SAIDA)
      expect(saida().value).toBe('{\n  "codigo_filial": "string",\n  "quantidade": "number",\n  "data": "date"\n}')
      expect(validacaoSaida()).toHaveTextContent('JSON válido')
      expect(validacaoSaida()).toHaveTextContent('3 campos: codigo_filial (string), quantidade (number), data (date)')
      expect(entrada()).toHaveValue('')

      await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' }))
      expect(entrada()).toHaveValue(MODELO_JSON_ENTRADA)
    })
  })

  describe('botão "Concluir e ativar" e o que falta', () => {

    it('mostra só o que falta, na ordem, conforme os campos são preenchidos', async () => {
      const user = usuarioRapido()
      renderizar()

      await user.type(identificador(), 'devolucoes')
      expect(within(dialogo()).getByText('falta: URL válida, JSON de saída válido, JSON de entrada válido')).toBeInTheDocument()

      await colar(user, url(), URL_VALIDA)
      expect(within(dialogo()).getByText('falta: JSON de saída válido, JSON de entrada válido')).toBeInTheDocument()

      // Saída sem mapeamento (11/11/2026): com a saída válida, só a entrada falta.
      await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de saída' }))
      expect(within(dialogo()).getByText('falta: JSON de entrada válido')).toBeInTheDocument()
      expect(concluir()).toBeDisabled()

      await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' }))
      expect(within(dialogo()).getByText(TUDO_PREENCHIDO)).toBeInTheDocument()
      expect(within(dialogo()).queryByText(/^falta:/)).not.toBeInTheDocument()
      expect(concluir()).toBeEnabled()
      expect(concluir()).toHaveAccessibleDescription(TUDO_PREENCHIDO)
    })

    it.each([
      ['sem http:// ou https:// ou com ftp://', ['www.exemplo.com/consulta', 'ftp://exemplo.com']],
      ['com espaço ou só "https://"', ['https://exemplo.com/minha consulta', 'https://']],
    ] as const)('URL inválida (%s) continua em "falta: URL válida" e bloqueia o botão', async (_caso, textos) => {
      const user = usuarioRapido()
      renderizar()
      // Colar (a transformação do identificador ao digitar tem os seus próprios testes).
      await colar(user, identificador(), 'devolucoes')
      await preencherIntegracao(user)

      for (const texto of textos) {
        await substituir(user, url(), texto)

        expect(within(dialogo()).getByText('falta: URL válida')).toBeInTheDocument()
        expect(concluir()).toBeDisabled()
      }
    })

    it('JSON de saída inválido ou JSON de entrada com erro bloqueiam o botão', async () => {
      const user = usuarioRapido()
      renderizar()
      await colar(user, identificador(), 'devolucoes')
      await preencherIntegracao(user)

      await substituir(user, saida(), '{"valor": 1,}')
      expect(within(dialogo()).getByText('falta: JSON de saída válido')).toBeInTheDocument()
      expect(concluir()).toBeDisabled()

      await substituir(user, saida(), MODELO_JSON_SAIDA)
      expect(within(dialogo()).getByText(TUDO_PREENCHIDO)).toBeInTheDocument()
      await substituir(user, entrada(), '{"a": "%foo%"}')
      expect(within(dialogo()).getByText('falta: JSON de entrada válido')).toBeInTheDocument()
      expect(concluir()).toBeDisabled()
    })

    it('identificador só com espaços ou só com caracteres inválidos (descartados) continua faltando e não confirma', async () => {
      const user = usuarioRapido()
      const { onConfirmar } = renderizar()
      await preencherIntegracao(user)

      for (const texto of ['   ', 'çã !/@']) {
        await user.type(identificador(), texto)

        expect(identificador()).toHaveValue('')
        expect(within(dialogo()).getByText('falta: identificador')).toBeInTheDocument()
        expect(concluir()).toBeDisabled()
        await user.click(concluir())
        expect(onConfirmar).not.toHaveBeenCalled()
      }
    })

    it('Enter no identificador com campos faltando não confirma', async () => {
      const user = usuarioRapido()
      const { onConfirmar } = renderizar()

      await user.type(identificador(), 'devolucoes{Enter}')

      expect(onConfirmar).not.toHaveBeenCalled()
    })

    it('com concluindo, "Concluir e ativar" fica desabilitado mesmo com tudo preenchido', async () => {
      const user = usuarioRapido()
      const { rerenderizar } = renderizar()
      await user.type(identificador(), 'devolucoes')
      await preencherIntegracao(user)
      expect(concluir()).toBeEnabled()

      rerenderizar({ concluindo: true })

      expect(concluir()).toBeDisabled()
    })
  })

  describe('confirmação', () => {
    it('confirma com o identificador limpo, a URL sem espaços nas pontas, os dois JSONs e as variáveis usadas (sem mapeamento)', async () => {
      const user = usuarioRapido()
      const { onConfirmar } = renderizar()

      await user.type(identificador(), ' devolucoes_venda ')
      expect(identificador()).toHaveValue('DEVOLUCOES_VENDA')
      await colar(user, url(), `  ${URL_VALIDA}  `)
      await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de saída' }))
      await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' }))
      await user.click(concluir())

      expect(onConfirmar).toHaveBeenCalledTimes(1)
      expect(vi.mocked(onConfirmar).mock.calls[0][0]).toStrictEqual({
        identificador: 'DEVOLUCOES_VENDA',
        url: URL_VALIDA,
        parametrosSaida: MODELO_JSON_SAIDA,
        parametrosEntrada: MODELO_JSON_ENTRADA,
        variaveisUsadas: ['dataInicial', 'dataFinal', 'empresas'],
      })
    })

    /**
     * Saída sem mapeamento (11/11/2026): qualquer saída válida (objeto "chave: tipo" não vazio) libera o
     * botão, mesmo sem campos com cara de filial ou valor, e é confirmada como digitada.
     */
    it('qualquer saída válida (com date e boolean, sem campos de filial ou valor) libera o botão e é confirmada como digitada, sem mapeamento', async () => {
      const user = usuarioRapido()
      const { onConfirmar } = renderizar()
      await user.type(identificador(), 'devolucoes')
      await preencherIntegracao(user)
      const saidaLivre = '{ "descricao": "string", "ativo": "boolean", "datCpt": "date" }'

      await substituir(user, saida(), saidaLivre)

      expect(validacaoSaida()).toHaveTextContent('3 campos: descricao (string), ativo (boolean), datCpt (date)')
      expect(within(dialogo()).getByText(TUDO_PREENCHIDO)).toBeInTheDocument()
      expect(concluir()).toBeEnabled()
      await user.click(concluir())
      expect(onConfirmar).toHaveBeenCalledWith(expect.objectContaining({ parametrosSaida: saidaLivre }))
      expect(vi.mocked(onConfirmar).mock.calls[0][0]).not.toHaveProperty('mapeamento')
    })
  })

  describe('identificador: só A–Z, 0–9, "_", "-" e "." (regra do back-end de 06/11/2026), inválidos descartados na hora', () => {
    const CASOS: Array<[string, string]> = [
      ['ação ok', 'AOOK'],
      ['NOVOS-CLIENTES 2', 'NOVOS-CLIENTES2'],
      ['novos_clientes', 'NOVOS_CLIENTES'],
      ['fat.liq-2026 /!', 'FAT.LIQ-2026'],
    ]

    it('ao digitar, o campo mostra o texto em maiúsculas e sem os caracteres inválidos', async () => {
      const user = usuarioRapido()
      renderizar()

      for (const [texto, esperado] of CASOS) {
        await user.clear(identificador())
        await user.type(identificador(), texto)
        expect(identificador()).toHaveValue(esperado)
      }
    })

    it('ao colar, o campo mostra o texto em maiúsculas e sem os caracteres inválidos', async () => {
      const user = usuarioRapido()
      renderizar()

      for (const [texto, esperado] of [...CASOS, ['Devoluções de venda-2', 'DEVOLUESDEVENDA-2'] as [string, string]]) {
        await user.clear(identificador())
        await colar(user, identificador(), texto)
        expect(identificador()).toHaveValue(esperado)
      }
    })

    it('escolher uma sugestão com caracteres inválidos preenche o campo com o identificador limpo, que é o confirmado', async () => {
      const user = usuarioRapido()
      const { onConfirmar } = renderizar({ identificadores: [{ identificador: 'vendas líq-2', quantidade: 1 }] })

      const grupo = within(dialogo()).getByRole('group', { name: 'Identificadores existentes' })
      await user.click(within(grupo).getByRole('button', { name: /usado por 1 dado$/ }))
      expect(identificador()).toHaveValue('VENDASLQ-2')

      await preencherIntegracao(user)
      await user.click(concluir())
      expect(onConfirmar).toHaveBeenCalledWith(expect.objectContaining({ identificador: 'VENDASLQ-2' }))
    })

    it('mostra as sugestões "{IDENTIFICADOR} — usado por 1 dado" ou "… usado por {n} dados" (singular só para 1); clicar preenche o campo', async () => {
      const user = usuarioRapido()
      renderizar()

      const grupo = within(dialogo()).getByRole('group', { name: 'Identificadores existentes' })
      expect(within(grupo).getAllByRole('button')).toHaveLength(4)
      await user.click(within(grupo).getByRole('button', { name: 'FATURAMENTO — usado por 1 dado' }))
      expect(identificador()).toHaveValue('FATURAMENTO')
    })

    it('sem identificadores recebidos não mostra a lista de sugestões', () => {
      renderizar({ identificadores: [] })

      expect(within(dialogo()).queryByRole('group', { name: 'Identificadores existentes' })).not.toBeInTheDocument()
    })
  })

  describe('validação em tempo real dos parâmetros de saída', () => {
    it('saída válida ("chave: tipo"): "JSON válido" com o resumo "N campos: campo (tipo), ..."', async () => {
      const user = usuarioRapido()
      renderizar()

      await colar(user, saida(), '{ "codemp": "string", "codfil": "string", "vlrLiq": "number" }')

      const validacao = validacaoSaida()!
      expect(validacao).toHaveTextContent('JSON válido')
      expect(validacao).toHaveTextContent('3 campos: codemp (string), codfil (string), vlrLiq (number)')
      expect(validacao).not.toHaveTextContent('inválido')
    })

    it('saída inválida: "JSON de saída inválido" com linha, coluna e explicação em português; apagar o conteúdo volta ao estado vazio', async () => {
      const user = usuarioRapido()
      renderizar()

      await colar(user, saida(), '{"valor": 1,}')

      const validacao = validacaoSaida()!
      expect(validacao).toHaveTextContent('JSON de saída inválido')
      expect(validacao).toHaveTextContent('Linha 1, coluna 12: vírgula sobrando')

      await user.clear(saida())

      expect(textoDe(validacaoSaida())).toBe('')
    })

    it('tipo desconhecido e objeto vazio são inválidos, com a explicação', async () => {
      const user = usuarioRapido()
      renderizar()

      await colar(user, saida(), '{"codfil": "texto"}')

      expect(validacaoSaida()).toHaveTextContent('JSON de saída inválido')
      expect(validacaoSaida()).toHaveTextContent('O campo "codfil" da saída tem tipo "texto"; use string, number, date ou boolean')

      await substituir(user, saida(), '{}')

      expect(validacaoSaida()).toHaveTextContent('JSON de saída inválido')
      expect(validacaoSaida()).toHaveTextContent('A saída precisa descrever ao menos um campo, ex.: { "codfil": "string", "vlrLiq": "number" }')
    })
  })

  /**
   * Alteração de 11/11/2026 (saída por "chave: tipo", opção B — `docs/propostas-backend/FRONT-saida-chave-tipo.md`):
   * a saída descreve **um item** da resposta como objeto `{ "campo": "tipo" }` (`string`, `number`, `date`,
   * `boolean`). Um texto abaixo do campo orienta o formato; "Inserir modelo de saída" gera o modelo. A lista
   * (formato antigo) é inválida: a modal só salva no formato novo (decisão do usuário). O grupo "Marcadores da
   * saída" (F5.21) foi retirado.
   *
   * Alteração de 11/11/2026 (contrato final — `docs/backend/RESPOSTA-saida-sem-mapeamento (1).md`, seção 4): a
   * saída é só documentação e os nomes são livres. O modelo passa a ser o genérico
   * `{ "codigo_filial": "string", "quantidade": "number", "data": "date" }` (o mesmo do indicador) e o texto de
   * ajuda passa a ser o sugerido pelo back-end.
   */
  describe('saída por "chave: tipo"', () => {
    const ORIENTACAO = 'Descreva um item da resposta do web service com o tipo de cada campo. É só referência para a equipe de desenvolvimento; os nomes são livres.'

    it('mostra o texto de orientação do formato, depois do campo de saída e antes do campo de entrada', () => {
      renderizar()

      const orientacao = within(dialogo()).getByText(ORIENTACAO)
      expect(saida().compareDocumentPosition(orientacao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(orientacao.compareDocumentPosition(entrada()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(within(dialogo()).queryByText(/Lista com um item por filial/)).not.toBeInTheDocument()
    })

    it.each([
      ['com valores', '[{"codfil": "101", "vlrLiq": "1500,00"}]'],
      ['com marcadores', '[{"codfil": "%filial%", "vlrLiq": "%valor%"}]'],
    ])('lista (formato antigo) %s é inválida e bloqueia o botão', async (_caso, texto) => {
      const user = usuarioRapido()
      renderizar()
      await colar(user, identificador(), 'devolucoes')
      await preencherIntegracao(user)
      expect(concluir()).toBeEnabled()

      await substituir(user, saida(), texto)

      expect(validacaoSaida()).toHaveTextContent('JSON de saída inválido')
      expect(validacaoSaida()).toHaveTextContent(FORMATO_ANTIGO)
      expect(concluir()).toBeDisabled()
    })
  })

  /**
   * Alteração de 11/11/2026 (saída sem mapeamento — `docs/propostas-backend/RESPOSTA-FRONT-saida-sem-mapeamento.md`):
   * os parâmetros de saída servem só para mostrar ao back-end qual a saída esperada do web service; **não há
   * amarração** na modal. As listas "Campo da filial", "Campo do valor", "Campo da meta" e "Campo da
   * competência" deixam de existir, o "falta: ..." não cita mais nenhum "campo da ..." e o grupo
   * "Marcadores da saída" (F5.21) foi retirado. Que qualquer saída válida libera o botão está em "confirmação".
   */
  describe('sem mapeamento da saída nem marcadores', () => {
    it('não há listas do mapeamento, grupo "Marcadores da saída" nem botões de marcador fora das "Variáveis disponíveis"; o "falta: ..." nunca cita um "campo da ..."', async () => {
      const user = usuarioRapido()
      renderizar()
      const rodape = () => within(dialogo()).getByText(/^(falta:|Todos os campos)/)

      expect(rodape()).not.toHaveTextContent(/campo d[ao]/)
      await colar(user, saida(), '{"codfil": "string",')
      expect(rodape()).not.toHaveTextContent(/campo d[ao]/)
      await substituir(user, saida(), SAIDA_COMPLETA)
      expect(rodape()).not.toHaveTextContent(/campo d[ao]/)

      for (const rotulo of ROTULOS_MAPEAMENTO) {
        expect(within(dialogo()).queryByLabelText(new RegExp(`^${rotulo}`))).not.toBeInTheDocument()
      }
      expect(within(dialogo()).queryAllByRole('combobox')).toHaveLength(0)
      expect(within(dialogo()).queryByText('Selecione o campo')).not.toBeInTheDocument()

      expect(within(dialogo()).queryByRole('group', { name: 'Marcadores da saída' })).not.toBeInTheDocument()
      expect(within(dialogo()).queryByRole('button', { name: /%valor%/ })).not.toBeInTheDocument()
      expect(within(dialogo()).queryByRole('button', { name: /%meta%/ })).not.toBeInTheDocument()
      // %competencia% é variável da entrada (F5.15): continua só no grupo "Variáveis disponíveis".
      expect(within(variaveisDisponiveis()).getByRole('button', { name: /%competencia%/ })).toBeInTheDocument()
      const marcadoresForaDasVariaveis = within(dialogo())
        .queryAllByRole('button', { name: /%[^%\s]+%/ })
        .filter((botao) => !variaveisDisponiveis().contains(botao))
      expect(marcadoresForaDasVariaveis).toHaveLength(0)
    })
  })

  describe('validação em tempo real dos parâmetros de entrada', () => {
    it('entrada válida (modelo SOAP do documento): variáveis usadas e prévia com valores de exemplo', async () => {
      const user = usuarioRapido()
      renderizar()

      await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' }))

      const validacao = validacaoEntrada()!
      expect(validacao).toHaveTextContent('JSON válido')
      expect(within(validacao).getByText('Variáveis usadas: %dataInicial%, %dataFinal%, %empresas%')).toBeInTheDocument()
      expect(validacao.textContent).toContain('"operacao": "NomeDaOperacao"')
      expect(validacao.textContent).toContain('"EDatIni": "01/10/2026"')
      expect(validacao.textContent).toContain('"EDatFim": "31/10/2026"')
      expect(validacao.textContent).toContain('"ECodEmp": "1,6,7,8,9"')
      expect(validacao).not.toHaveTextContent('%filial% não tem valor')
    })

    it('com cálculos: cada um como "<caminho>: <expressão> = <resultado>", com o caminho completo', async () => {
      const user = usuarioRapido()
      renderizar()

      await colar(user, entrada(), soap({ EDatIni: '%dataInicial% - 3m', EDias: '%dataFinal% - %dataInicial% + 1' }))

      const validacao = validacaoEntrada()!
      expect(within(validacao).getByText('parametros.EDatIni: %dataInicial% - 3m = 01/07/2026')).toBeInTheDocument()
      expect(within(validacao).getByText('parametros.EDias: %dataFinal% - %dataInicial% + 1 = 31')).toBeInTheDocument()
      expect(validacao.textContent).toContain('"EDatIni": "01/07/2026"')
      expect(validacao.textContent).toContain('"EDias": "31"')
    })

    it('valores de exemplo vêm do dado: 3 meses retroativos → "(%mesesRetro% * 30) - 1" = 89; "31/01/2026 + 1m" = 28/02/2026', async () => {
      const user = usuarioRapido()
      renderizar({ dado: DEVOLUCOES_3_MESES })

      await colar(user, entrada(), soap({ dias: '(%mesesRetro% * 30) - 1', data: '31/01/2026 + 1m', inicio: '%dataInicial% - 30' }))

      const validacao = validacaoEntrada()!
      expect(within(validacao).getByText('parametros.dias: (%mesesRetro% * 30) - 1 = 89')).toBeInTheDocument()
      expect(within(validacao).getByText('parametros.data: 31/01/2026 + 1m = 28/02/2026')).toBeInTheDocument()
      expect(within(validacao).getByText('parametros.inicio: %dataInicial% - 30 = 01/09/2026')).toBeInTheDocument()
    })

    it('com janela retroativa 1 e coleta sem dia: mesesRetro 1 e diaColeta 1', async () => {
      const user = usuarioRapido()
      renderizar({ dado: DEVOLUCOES })

      await colar(user, entrada(), soap({ dias: '(%mesesRetro% * 30) - 1', dia: '%diaColeta% + 0' }))

      expect(within(validacaoEntrada()!).getByText('parametros.dias: (%mesesRetro% * 30) - 1 = 29')).toBeInTheDocument()
      expect(within(validacaoEntrada()!).getByText('parametros.dia: %diaColeta% + 0 = 1')).toBeInTheDocument()
    })

    it('a data atual (hoje) define o período: hoje = 05/03/2026 → competência 03/2026', async () => {
      const user = usuarioRapido()
      renderizar({ hoje: new Date(2026, 2, 5) })

      await colar(user, entrada(), soap({ c: '%competencia%', fim: '%dataFinal% + 0' }))

      expect(validacaoEntrada()!.textContent).toContain('"c": "03/2026"')
      expect(within(validacaoEntrada()!).getByText('parametros.fim: %dataFinal% + 0 = 31/03/2026')).toBeInTheDocument()
    })

    it('entrada inválida: "JSON de entrada inválido" com a lista de todos os erros', async () => {
      const user = usuarioRapido()
      renderizar()

      await colar(user, entrada(), soap({ a: '%foo%', b: '5 / 0', c: '%zona% + 1' }))

      const validacao = validacaoEntrada()!
      expect(validacao).toHaveTextContent('JSON de entrada inválido')
      expect(within(validacao).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Campo "parametros.a": variável desconhecida %foo% em "%foo%"',
        'Campo "parametros.b": divisão por zero em "5 / 0"',
        'Campo "parametros.c": variável de texto %zona% em conta em "%zona% + 1"',
      ])
    })

    /**
     * Alteração de 11/11/2026 (executor — `FRONT-meta-via-api-fase2.md`, seção 2.1): a entrada precisa do
     * formato SOAP `{ operacao, parametros }` (ou `chamadas`); o formato antigo bloqueia o botão.
     */
    it('formato antigo (sem operacao nem parametros): "JSON de entrada inválido" com a explicação e botão bloqueado', async () => {
      const user = usuarioRapido()
      renderizar()
      await user.type(identificador(), 'devolucoes')
      await preencherIntegracao(user)
      expect(concluir()).toBeEnabled()

      await substituir(user, entrada(), '{"filial": "%filial%", "competencia": "%competencia%"}')

      const validacao = validacaoEntrada()!
      expect(validacao).toHaveTextContent('JSON de entrada inválido')
      expect(within(validacao).getAllByRole('listitem').map((item) => item.textContent)).toEqual([SEM_FORMATO_SOAP])
      expect(within(dialogo()).getByText('falta: JSON de entrada válido')).toBeInTheDocument()
      expect(concluir()).toBeDisabled()
    })

    it('operacao com espaço ou vazia, parametros em lista e chamada sem parametros → "JSON de entrada inválido" com a explicação', async () => {
      const user = usuarioRapido()
      renderizar()

      for (const [texto, mensagem] of [
        ['{"operacao": "Vol Ven", "parametros": {}}', '"operacao" só aceita letras, números e _'],
        ['{"operacao": "", "parametros": {}}', '"operacao" não pode ficar vazia'],
        ['{"operacao": "Consulta", "parametros": []}', '"parametros" deve ser um objeto'],
        ['{"operacao": "Consulta", "chamadas": [{}]}', 'Chamada 1: falta "parametros"'],
      ]) {
        await substituir(user, entrada(), texto)

        expect(validacaoEntrada()).toHaveTextContent('JSON de entrada inválido')
        expect(within(validacaoEntrada()!).getAllByRole('listitem').map((item) => item.textContent)).toEqual([mensagem])
      }
    })

    it('várias chamadas ("chamadas") são aceitas e os cálculos mostram o caminho da chamada', async () => {
      const user = usuarioRapido()
      renderizar()

      await colar(
        user,
        entrada(),
        JSON.stringify({ operacao: 'Consulta', chamadas: [{ parametros: { EDatIni: '%dataInicial%' } }, { parametros: { EDatIni: '%dataInicial% - 1m' } }] }),
      )

      expect(validacaoEntrada()).toHaveTextContent('JSON válido')
      expect(within(validacaoEntrada()!).getByText('chamadas[1].parametros.EDatIni: %dataInicial% - 1m = 01/09/2026')).toBeInTheDocument()
    })

    /**
     * Aviso não bloqueante (fase 2, seção 2.3): numa chamada que traz todas as filiais, %filial%,
     * %colaborador% e %zona% não têm valor. Aparece dentro da região "Validação dos parâmetros de entrada",
     * com a entrada válida, e não impede concluir.
     */
    describe('aviso de %filial% (consulta que traz todas as filiais)', () => {
      it('entrada válida com %filial%: "JSON válido", o aviso e o botão continua habilitado', async () => {
        const user = usuarioRapido()
        const { onConfirmar } = renderizar()
        await user.type(identificador(), 'devolucoes')
        await preencherIntegracao(user)

        await substituir(user, entrada(), soap({ ECodFil: '%filial%', EDatIni: '%dataInicial%' }))

        const validacao = validacaoEntrada()!
        expect(validacao).toHaveTextContent('JSON válido')
        expect(within(validacao).getByText(AVISO_FILIAL)).toBeInTheDocument()
        expect(within(dialogo()).getByText(TUDO_PREENCHIDO)).toBeInTheDocument()
        expect(concluir()).toBeEnabled()
        await user.click(concluir())
        expect(onConfirmar).toHaveBeenCalledWith(expect.objectContaining({ variaveisUsadas: ['filial', 'dataInicial'] }))
      })

      it('%colaborador% e %zona% também avisam, um aviso por variável; sem elas (com %empresas%) ou com a entrada inválida não há aviso', async () => {
        const user = usuarioRapido()
        renderizar()

        await colar(user, entrada(), soap({ c: '%colaborador%', z: '%zona%' }))

        expect(within(validacaoEntrada()!).getByText('%colaborador% não tem valor numa consulta que traz todas as filiais; use %empresas%.')).toBeInTheDocument()
        expect(within(validacaoEntrada()!).getByText('%zona% não tem valor numa consulta que traz todas as filiais; use %empresas%.')).toBeInTheDocument()

        await substituir(user, entrada(), soap({ ECodEmp: '%empresas%' }))

        expect(validacaoEntrada()).toHaveTextContent('JSON válido')
        expect(within(dialogo()).queryByText(/não tem valor numa consulta/)).not.toBeInTheDocument()

        await substituir(user, entrada(), soap({ f: '%filial%', x: '%foo%' }))

        expect(validacaoEntrada()).toHaveTextContent('JSON de entrada inválido')
        expect(within(dialogo()).queryByText(AVISO_FILIAL)).not.toBeInTheDocument()
      })
    })

    it('entrada mal formada: erro com linha e coluna', async () => {
      const user = usuarioRapido()
      renderizar()

      await colar(user, entrada(), '{"a": "1",}')

      const validacao = validacaoEntrada()!
      expect(validacao).toHaveTextContent('JSON de entrada inválido')
      expect(within(validacao).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Linha 1, coluna 10: vírgula sobrando',
      ])
    })
  })

  describe('lista de variáveis (da API) e operadores', () => {
    it('mostra as variáveis recebidas como botões com %nome% e a descrição, e os operadores + - * / ^ ( ), nesta ordem', () => {
      renderizar()

      const grupo = variaveisDisponiveis()
      expect(within(grupo).getAllByRole('button')).toHaveLength(13)
      for (const variavel of variaveisIntegracaoSemExemplo()) {
        expect(botaoVariavel(variavel.nome)).toHaveTextContent(`%${variavel.nome}%`)
        expect(botaoVariavel(variavel.nome)).toHaveTextContent(variavel.descricao)
      }
      expect(within(operadores()).getAllByRole('button').map((b) => b.textContent)).toEqual(['+', '-', '*', '/', '^', '(', ')'])
    })

    it('clicar em uma variável insere %nome% no ponto do cursor da entrada; cliques seguidos continuam do ponto inserido', async () => {
      const user = usuarioRapido()
      renderizar()
      await colar(user, entrada(), '{"a": ""}')
      await posicionarCursor(user, entrada(), 7)

      await user.click(botaoVariavel('mes'))
      expect(entrada()).toHaveValue('{"a": "%mes%"}')

      await user.click(within(operadores()).getByRole('button', { name: '+' }))
      expect(entrada()).toHaveValue('{"a": "%mes%+"}')

      await user.click(botaoVariavel('ano'))
      expect(entrada()).toHaveValue('{"a": "%mes%+%ano%"}')
    })

    it('com um trecho selecionado, a variável substitui a seleção', async () => {
      const user = usuarioRapido()
      renderizar()
      await colar(user, entrada(), '{"a": "xyz"}')
      await posicionarCursor(user, entrada(), 7, 10)

      await user.click(botaoVariavel('ano'))

      expect(entrada()).toHaveValue('{"a": "%ano%"}')
    })

    it('cada operador (+ - * / ^ ( )) é inserido no ponto do cursor', async () => {
      const user = usuarioRapido()
      renderizar()

      for (const operador of ['+', '-', '*', '/', '^', '(', ')']) {
        await substituir(user, entrada(), '{"a": "1"}')
        await posicionarCursor(user, entrada(), 8)

        await user.click(within(operadores()).getByRole('button', { name: operador }))

        expect(entrada()).toHaveValue(`{"a": "1${operador}"}`)
      }
    })

    describe('onde inserir quando o usuário ainda não posicionou o cursor (decisão de 10/11/2026: no fim)', () => {
      it('depois de "Inserir modelo de entrada", sem clicar na caixa, a variável vai para o fim do texto (não para o início)', async () => {
        const user = usuarioRapido()
        renderizar()
        await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' }))

        await user.click(botaoVariavel('mes'))

        expect(entrada()).toHaveValue(`${MODELO_JSON_ENTRADA}%mes%`)
      })

      it('"Inserir modelo de entrada" reinicia o cursor: a posição escolhida antes deixa de valer e a inserção vai para o fim', async () => {
        const user = usuarioRapido()
        renderizar()
        await colar(user, entrada(), '{"a": ""}')
        await posicionarCursor(user, entrada(), 7)

        await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' }))
        await user.click(botaoVariavel('mes'))
        await user.click(within(operadores()).getByRole('button', { name: '+' }))

        expect(entrada()).toHaveValue(`${MODELO_JSON_ENTRADA}%mes%+`)
      })

      it('o cursor movido pelo teclado (digitação e setas) também conta como posicionado pelo usuário', async () => {
        const user = usuarioRapido()
        renderizar()
        await user.type(entrada(), '{{"a": ""}')
        await user.keyboard('{ArrowLeft}{ArrowLeft}')

        await user.click(botaoVariavel('ano'))

        expect(entrada()).toHaveValue('{"a": "%ano%"}')
      })

      it('a última posição da entrada continua valendo depois de usar outro campo', async () => {
        const user = usuarioRapido()
        renderizar()
        await colar(user, entrada(), '{"a": ""}')
        await posicionarCursor(user, entrada(), 7)
        await colar(user, url(), URL_VALIDA)

        await user.click(botaoVariavel('mes'))

        expect(entrada()).toHaveValue('{"a": "%mes%"}')
      })
    })

    it('em entrada vazia, clicar em uma variável insere %nome%', async () => {
      const user = usuarioRapido()
      renderizar()

      await user.click(botaoVariavel('filial'))

      expect(entrada()).toHaveValue('%filial%')
    })

    it('variáveis já usadas na entrada ficam destacadas (aria-pressed)', async () => {
      const user = usuarioRapido()
      renderizar()

      expect(botaoVariavel('filial')).toHaveAttribute('aria-pressed', 'false')
      await user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' }))

      for (const nome of ['dataInicial', 'dataFinal', 'empresas']) {
        expect(botaoVariavel(nome)).toHaveAttribute('aria-pressed', 'true')
      }
      for (const nome of ['filial', 'empresa', 'colaborador', 'zona', 'mes', 'ano', 'competencia', 'hoje', 'diaColeta', 'mesesRetro']) {
        expect(botaoVariavel(nome)).toHaveAttribute('aria-pressed', 'false')
      }
    })

    it('enquanto as variáveis carregam, mostra "Carregando variáveis…"', () => {
      renderizar({ variaveis: [], carregandoVariaveis: true })

      expect(within(dialogo()).getByText('Carregando variáveis…')).toBeInTheDocument()
      expect(within(variaveisDisponiveis()).queryAllByRole('button', { name: /^%/ })).toHaveLength(0)
    })

    it('erro ao carregar as variáveis: mostra o erro, a lista fica vazia e toda variável é desconhecida', async () => {
      const user = usuarioRapido()
      renderizar({ variaveis: [], erroVariaveis: 'Não foi possível carregar as variáveis.' })

      expect(within(dialogo()).getByText('Não foi possível carregar as variáveis.')).toBeInTheDocument()
      expect(within(variaveisDisponiveis()).queryAllByRole('button', { name: /^%/ })).toHaveLength(0)

      await colar(user, entrada(), soap({ ECodEmp: '%empresas%' }))
      expect(within(validacaoEntrada()!).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Campo "parametros.ECodEmp": variável desconhecida %empresas% em "%empresas%"',
      ])
    })
  })

  describe('erro da API e cancelamento', () => {
    it('exibe o erro recebido em alerta dentro do diálogo, mantendo os campos preenchidos', async () => {
      const user = usuarioRapido()
      const { rerenderizar } = renderizar()
      await user.type(identificador(), 'xpto')
      await preencherIntegracao(user)

      rerenderizar({ identificadores: [], erro: 'Identificador sem coleta cadastrada.' })

      expect(within(dialogo()).getByRole('alert')).toHaveTextContent('Identificador sem coleta cadastrada.')
      expect(identificador()).toHaveValue('XPTO')
      expect(url()).toHaveValue(URL_VALIDA)
      expect(saida()).toHaveValue(MODELO_JSON_SAIDA)
      expect(entrada()).toHaveValue(MODELO_JSON_ENTRADA)
    })

    it('Cancelar e Esc chamam onCancelar sem confirmar', async () => {
      const user = usuarioRapido()
      const { onConfirmar, onCancelar } = renderizar()

      await user.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }))
      await user.keyboard('{Escape}')

      expect(onCancelar).toHaveBeenCalledTimes(2)
      expect(onConfirmar).not.toHaveBeenCalled()
    })
  })

  describe('valores de exemplo da API (alteração de 09/11/2026): o exemplo de cada variável prevalece na prévia local', () => {
    function variavel(nome: string, exemplo: string | null): VariavelIntegracao[] {
      return variaveisIntegracaoSemExemplo().map((v) => (v.nome === nome ? { ...v, exemplo } : v))
    }

    it('com os exemplos da API (filial 100, período 10/2026, 3 meses retroativos), a prévia usa esses valores e não os do dado/hoje', async () => {
      const user = usuarioRapido()
      renderizar({ dado: DEVOLUCOES, hoje: new Date(2026, 2, 5), variaveis: variaveisIntegracao() })

      await colar(
        user,
        entrada(),
        soap({ filial: '%filial%', c: '%competencia%', dias: '(%mesesRetro% * 30) - 1', inicio: '%dataInicial% - 30', h: '%hoje% + 0' }),
      )

      const validacao = validacaoEntrada()!
      expect(validacao.textContent).toContain('"filial": "100"')
      expect(validacao.textContent).toContain('"c": "10/2026"')
      expect(within(validacao).getByText('parametros.dias: (%mesesRetro% * 30) - 1 = 89')).toBeInTheDocument()
      expect(within(validacao).getByText('parametros.inicio: %dataInicial% - 30 = 01/09/2026')).toBeInTheDocument()
      expect(within(validacao).getByText('parametros.h: %hoje% + 0 = 09/11/2026')).toBeInTheDocument()
    })

    it('número com vírgula no exemplo ("2,5") entra na conta', async () => {
      const user = usuarioRapido()
      renderizar({ variaveis: variavel('mesesRetro', '2,5') })

      await colar(user, entrada(), soap({ x: '%mesesRetro% * 2' }))

      expect(within(validacaoEntrada()!).getByText('parametros.x: %mesesRetro% * 2 = 5')).toBeInTheDocument()
    })

    it('exemplo ausente (null) usa o valor do dado: Devoluções com 3 meses retroativos → 89', async () => {
      const user = usuarioRapido()
      renderizar({ dado: DEVOLUCOES_3_MESES, variaveis: variavel('mesesRetro', null) })

      await colar(user, entrada(), soap({ dias: '(%mesesRetro% * 30) - 1' }))

      expect(within(validacaoEntrada()!).getByText('parametros.dias: (%mesesRetro% * 30) - 1 = 89')).toBeInTheDocument()
    })

    it('exemplo que não se converte no tipo ("abc" para número) usa o valor do dado: janela 1 → 29', async () => {
      const user = usuarioRapido()
      renderizar({ dado: DEVOLUCOES, variaveis: variavel('mesesRetro', 'abc') })

      await colar(user, entrada(), soap({ dias: '(%mesesRetro% * 30) - 1' }))

      expect(within(validacaoEntrada()!).getByText('parametros.dias: (%mesesRetro% * 30) - 1 = 29')).toBeInTheDocument()
    })

    it('exemplo de data fora de dd/mm/aaaa usa o valor calculado de hoje', async () => {
      const user = usuarioRapido()
      renderizar({ hoje: new Date(2026, 9, 15), variaveis: variavel('hoje', '2026-11-09') })

      await colar(user, entrada(), soap({ h: '%hoje% + 0' }))

      expect(within(validacaoEntrada()!).getByText('parametros.h: %hoje% + 0 = 15/10/2026')).toBeInTheDocument()
    })
  })

  describe('erros por campo devolvidos pela API (400 { mensagem, erros } — alteração de 09/11/2026)', () => {
    const ERROS: ErroIntegracao[] = [
      { campo: 'identificador', mensagem: 'identificador invalido', linha: null, coluna: null, caminho: null, expressao: null },
      {
        campo: 'url',
        mensagem: 'a URL precisa comecar com http:// ou https://, sem espacos (ate 500 caracteres)',
        linha: null,
        coluna: null,
        caminho: null,
        expressao: null,
      },
      { campo: 'parametros de saida', mensagem: "virgula sobrando antes de '}'", linha: 3, coluna: 1, caminho: null, expressao: null },
      { campo: 'parametros de entrada', mensagem: 'divisao por zero', linha: null, coluna: null, caminho: 'inicio', expressao: '5 / 0' },
      {
        campo: 'parametros de entrada',
        mensagem: 'variavel desconhecida: %foo%',
        linha: null,
        coluna: null,
        caminho: 'fim',
        expressao: '%foo%',
      },
    ]

    it('a mensagem geral fica no alerta do diálogo e cada erro aparece junto ao seu campo, formatado; os campos não são apagados', async () => {
      const user = usuarioRapido()
      const { rerenderizar } = renderizar()
      await user.type(identificador(), 'xpto')
      await preencherIntegracao(user)

      rerenderizar({ erro: 'integracao invalida: URL ...', errosCampos: ERROS })

      const geral = within(dialogo()).getByText('integracao invalida: URL ...')
      expect(geral.closest('[role="alert"]')).not.toBeNull()

      expect(identificador()).toHaveAttribute('aria-invalid', 'true')
      expect(identificador()).toHaveAccessibleDescription(expect.stringContaining('identificador invalido'))
      expect(url()).toHaveAttribute('aria-invalid', 'true')
      expect(url()).toHaveAccessibleDescription(
        expect.stringContaining('a URL precisa comecar com http:// ou https://, sem espacos (ate 500 caracteres)'),
      )
      expect(saida()).toHaveAttribute('aria-invalid', 'true')
      expect(saida()).toHaveAccessibleDescription(expect.stringContaining("Linha 3, coluna 1: virgula sobrando antes de '}'"))
      expect(entrada()).toHaveAttribute('aria-invalid', 'true')
      expect(entrada()).toHaveAccessibleDescription(expect.stringContaining('Campo "inicio": divisao por zero em "5 / 0"'))
      expect(entrada()).toHaveAccessibleDescription(expect.stringContaining('Campo "fim": variavel desconhecida: %foo% em "%foo%"'))

      expect(identificador()).toHaveValue('XPTO')
      expect(url()).toHaveValue(URL_VALIDA)
      expect(saida()).toHaveValue(MODELO_JSON_SAIDA)
      expect(entrada()).toHaveValue(MODELO_JSON_ENTRADA)
    })

    /**
     * Contrato final da saída (11/11/2026 — `docs/backend/FRONT-saida-chave-tipo (1).md`, seção 3): o 400 traz
     * todos os erros de uma vez; cada `erros[]` com `campo: "parametros de saida"` aparece junto ao campo
     * "Parâmetros de saída", formatado por `formatarErroIntegracao` e sem interpretar o texto.
     */
    it('vários erros da saída no 400 aparecem juntos no campo "Parâmetros de saída", sem interpretar o texto', async () => {
      const user = usuarioRapido()
      const { rerenderizar } = renderizar()
      await user.type(identificador(), 'xpto')
      await preencherIntegracao(user)
      const errosSaida: ErroIntegracao[] = [
        {
          campo: 'parametros de saida',
          mensagem: 'o campo "x" da saida tem tipo "texto"; use string, number, date ou boolean',
          linha: null,
          coluna: null,
          caminho: null,
          expressao: null,
        },
        {
          campo: 'parametros de saida',
          mensagem: 'o campo "y" da saida tem tipo "inteiro"; use string, number, date ou boolean',
          linha: null,
          coluna: null,
          caminho: null,
          expressao: null,
        },
      ]

      rerenderizar({ erro: 'integracao invalida: parametros de saida', errosCampos: errosSaida })

      expect(saida()).toHaveAttribute('aria-invalid', 'true')
      expect(saida()).toHaveAccessibleDescription(
        expect.stringContaining('o campo "x" da saida tem tipo "texto"; use string, number, date ou boolean'),
      )
      expect(saida()).toHaveAccessibleDescription(
        expect.stringContaining('o campo "y" da saida tem tipo "inteiro"; use string, number, date ou boolean'),
      )
      expect(identificador()).not.toHaveAttribute('aria-invalid', 'true')
      expect(url()).not.toHaveAttribute('aria-invalid', 'true')
      expect(entrada()).not.toHaveAttribute('aria-invalid', 'true')
      expect(saida()).toHaveValue(MODELO_JSON_SAIDA)
    })

    describe('o erro do 400 some do campo quando o usuário o altera (decisão de 10/11/2026)', () => {
      const ERRO_GERAL = 'integracao invalida: URL ...'
      const MENSAGEM_URL = 'a URL precisa comecar com http:// ou https://'
      const MENSAGEM_IDENTIFICADOR = 'identificador invalido'
      const MENSAGEM_SAIDA = "virgula sobrando antes de '}'"
      const MENSAGENS_ENTRADA = ['divisao por zero', 'variavel desconhecida: %foo%']

      /** O campo deixa de estar inválido (aria-invalid deixa de ser "true") e a mensagem da API some dele e da modal. */
      function semErroDaApi(campo: HTMLElement, mensagem: string) {
        expect(campo).not.toHaveAttribute('aria-invalid', 'true')
        expect(campo).not.toHaveAccessibleDescription(expect.stringContaining(mensagem))
        expect(within(dialogo()).queryByText(mensagem, { exact: false })).not.toBeInTheDocument()
      }

      function todosInvalidos() {
        for (const campo of [identificador(), url(), saida(), entrada()]) {
          expect(campo).toHaveAttribute('aria-invalid', 'true')
        }
      }

      it('digitar na URL tira só o erro dela; renderizar de novo com a mesma lista (sem novo 400) não o traz de volta; um novo 400 (nova lista) volta a marcar, inclusive o campo já alterado', async () => {
        const user = usuarioRapido()
        const { rerenderizar } = renderizar()
        await user.type(identificador(), 'xpto')
        await preencherIntegracao(user)
        rerenderizar({ erro: ERRO_GERAL, errosCampos: ERROS })
        todosInvalidos()

        await user.type(url(), '/v2')

        semErroDaApi(url(), MENSAGEM_URL)
        expect(identificador()).toHaveAttribute('aria-invalid', 'true')
        expect(saida()).toHaveAttribute('aria-invalid', 'true')
        expect(entrada()).toHaveAttribute('aria-invalid', 'true')
        expect(within(dialogo()).getByText(ERRO_GERAL).closest('[role="alert"]')).not.toBeNull()

        rerenderizar({ erro: ERRO_GERAL, errosCampos: ERROS, concluindo: false })
        semErroDaApi(url(), MENSAGEM_URL)

        rerenderizar({ erro: ERRO_GERAL, errosCampos: [...ERROS] })
        todosInvalidos()
        expect(url()).toHaveAccessibleDescription(expect.stringContaining(MENSAGEM_URL))
      })

      /**
       * Cada alteração é feita com os erros dos quatro campos na tela (um novo 400 — nova lista — antes de cada
       * uma): só o campo alterado perde o erro, os outros continuam inválidos e o alerta geral fica.
       */
      it.each([
        ['identificador e saída', 'identificador-saida'],
        ['entrada', 'entrada'],
      ] as const)('digitar, escolher uma sugestão, "Inserir modelo" e inserir variável ou operador tiram só o erro do campo alterado; o alerta geral fica (%s)', async (_campos, grupo) => {
        const user = usuarioRapido()
        // Sem digitar o identificador antes, para a sugestão ser uma alteração real do campo.
        const { rerenderizar } = renderizar()
        await preencherIntegracao(user)
        const casos: Array<[string, () => Promise<void>, () => HTMLElement, string[]]> = [
          [
            'sugestão de identificador',
            () => user.click(within(within(dialogo()).getByRole('group', { name: 'Identificadores existentes' })).getByRole('button', { name: 'FATURAMENTO — usado por 1 dado' })),
            identificador,
            [MENSAGEM_IDENTIFICADOR],
          ],
          ['digitar no identificador', () => user.type(identificador(), '2'), identificador, [MENSAGEM_IDENTIFICADOR]],
          ['digitar na saída', () => user.type(saida(), ' '), saida, [MENSAGEM_SAIDA]],
          ['"Inserir modelo de saída"', () => user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de saída' })), saida, [MENSAGEM_SAIDA]],
          ['digitar na entrada', () => user.type(entrada(), ' '), entrada, MENSAGENS_ENTRADA],
          ['"Inserir modelo de entrada"', () => user.click(within(dialogo()).getByRole('button', { name: 'Inserir modelo de entrada' })), entrada, MENSAGENS_ENTRADA],
          ['inserir uma variável', () => user.click(botaoVariavel('mes')), entrada, MENSAGENS_ENTRADA],
          ['inserir um operador', () => user.click(within(operadores()).getByRole('button', { name: '+' })), entrada, MENSAGENS_ENTRADA],
        ]
        // Dividido em dois testes (estabilidade sob carga): os quatro primeiros casos mexem no identificador e na saída.
        const doGrupo = grupo === 'identificador-saida' ? casos.slice(0, 4) : casos.slice(4)

        for (const [, alterar, campoAlterado, mensagens] of doGrupo) {
          rerenderizar({ erro: ERRO_GERAL, errosCampos: [...ERROS] })
          todosInvalidos()

          await alterar()

          for (const mensagem of mensagens) semErroDaApi(campoAlterado(), mensagem)
          for (const campo of [identificador(), url(), saida(), entrada()].filter((c) => c !== campoAlterado())) {
            expect(campo).toHaveAttribute('aria-invalid', 'true')
          }
          expect(within(dialogo()).getByText(ERRO_GERAL).closest('[role="alert"]')).not.toBeNull()
        }
        if (grupo === 'identificador-saida') expect(identificador()).toHaveValue('FATURAMENTO2')
      })
    })

    /**
     * Alteração de 11/11/2026 (saída sem mapeamento): não há mais listas do mapeamento, então um 400 com
     * `campo` `"campo da filial"`, `"campo do valor"`, `"campo da meta"` ou `"campo da competencia"` (back-end
     * ainda sem a versão nova) vai para a lista do **alerta geral**, sem marcar a saída nem outro campo.
     */
    it('erros do 400 com "campo da filial", "campo do valor", "campo da meta" ou "campo da competencia" vão para o alerta geral, sem marcar campos', () => {
      const campos = ['campo da filial', 'campo do valor', 'campo da meta', 'campo da competencia']
      renderizar({
        erro: 'integracao invalida: ...',
        errosCampos: campos.map((campo) => ({ campo, mensagem: `informe o "${campo}"`, linha: null, coluna: null, caminho: null, expressao: null })),
      })

      const alerta = within(dialogo()).getByRole('alert')
      expect(alerta).toHaveTextContent('integracao invalida: ...')
      for (const campo of campos) expect(alerta).toHaveTextContent(`informe o "${campo}"`)
      for (const elemento of [identificador(), url(), saida(), entrada()]) {
        expect(elemento).not.toHaveAttribute('aria-invalid', 'true')
      }
    })

    it('só os campos com erro ficam marcados como inválidos', () => {
      renderizar({ erro: 'integracao invalida', errosCampos: [ERROS[1]] })

      expect(url()).toHaveAttribute('aria-invalid', 'true')
      for (const campo of [identificador(), saida(), entrada()]) {
        expect(campo).not.toHaveAttribute('aria-invalid', 'true')
      }
    })

    it('sem errosCampos (padrão []), nenhum campo fica inválido', () => {
      renderizar({ erro: 'Falha ao concluir.' })

      for (const campo of [identificador(), url(), saida(), entrada()]) {
        expect(campo).not.toHaveAttribute('aria-invalid', 'true')
      }
    })
  })
})
