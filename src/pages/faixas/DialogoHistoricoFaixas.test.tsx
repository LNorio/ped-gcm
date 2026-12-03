import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paraTabelaFaixas } from '../../services/adaptadores'
import { definirToken, limparToken } from '../../services/sessao'
import { type ChamadaRegistrada, respostaErro, respostaJson, type RotaFalsa, simularApi } from '../../test/apiFalsa'
import {
  historicoComAcaoFaixasApi,
  historicoComNulosFaixasApi,
  historicoExcluidaFaixasApi,
  historicoFaixasApi,
  TABELA_COMERCIAL_100_INATIVA_API,
  TABELA_COMERCIAL_101_API,
  TABELA_EXCLUIDO_101_API,
  versaoFaixasApi,
} from '../../test/faixasFalsos'
import { usuarioRapido } from '../../test/usuario'
import { formatarMoeda, formatarPercentual } from '../../utils/formato'
import { DialogoHistoricoFaixas, type DialogoHistoricoFaixasProps } from './DialogoHistoricoFaixas'

const COMERCIAL_101 = paraTabelaFaixas(TABELA_COMERCIAL_101_API)
const ROTA_TABELA_1 = '/api/ped/faixas/1'
const COLUNAS = ['Versão', 'Motivo', 'Data', 'Autor', 'Faixas', 'Ações']

/**
 * O diálogo consulta sozinho o histórico (`listarHistoricoFaixas`) ao abrir e as faixas de cada versão
 * (`obterFaixasDaVersao`) quando o usuário pede, como o `DialogoHistoricoMetas` (F6.8). Somente
 * leitura (RNF-01): não há ação de editar nem de excluir versões.
 */
describe('F8.5 — DialogoHistoricoFaixas (histórico de versões — RF-45, RNF-01)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  function renderizar(props: Partial<DialogoHistoricoFaixasProps> = {}, rotas: Record<string, RotaFalsa> = {}) {
    const chamadas = simularApi(fetchFalso, {
      [`GET ${ROTA_TABELA_1}/historico`]: () => respostaJson(historicoFaixasApi()),
      [`GET ${ROTA_TABELA_1}/versoes/1`]: () => respostaJson(versaoFaixasApi(1)),
      [`GET ${ROTA_TABELA_1}/versoes/2`]: () => respostaJson(versaoFaixasApi(2)),
      ...rotas,
    })
    const onFechar = props.onFechar ?? vi.fn()
    render(<DialogoHistoricoFaixas tabela={props.tabela === undefined ? COMERCIAL_101 : props.tabela} onFechar={onFechar} />)
    return { chamadas, onFechar }
  }

  const gets = (chamadas: ChamadaRegistrada[], caminho: string) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === caminho)
  const dialogo = () => screen.getByRole('dialog', { name: 'Histórico de versões' })
  const tabela = () => within(dialogo()).getByRole('table', { name: 'Versões' })
  const linhas = () => within(tabela()).getAllByRole('row').slice(1)
  const valoresDasFaixas = (elemento: HTMLElement) =>
    within(elemento)
      .getAllByRole('row')
      .slice(1)
      .map((linha) => within(linha).getAllByRole('cell').map((c) => c.textContent))

  it('com tabela null não renderiza nada nem consulta a API', () => {
    const { chamadas } = renderizar({ tabela: null })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(chamadas).toHaveLength(0)
  })

  it('abre "Histórico de versões" com o nome da tabela, anuncia o carregamento e consulta GET .../{id}/historico', async () => {
    const { chamadas } = renderizar()

    expect(dialogo()).toHaveTextContent('PED Comercial · Filial 101')
    expect(within(dialogo()).getByRole('status')).toHaveTextContent('Carregando histórico…')

    await waitFor(() => expect(tabela()).toBeInTheDocument())
    expect(gets(chamadas, `${ROTA_TABELA_1}/historico`)).toHaveLength(1)
  })

  it('lista versão, etiqueta "Vigente", motivo, data (dd/mm/aaaa hh:mm), autor e quantidade de faixas, na ordem da API (mais recente primeiro)', async () => {
    renderizar()

    await waitFor(() => expect(tabela()).toBeInTheDocument())

    expect(within(tabela()).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(COLUNAS)
    expect(linhas()).toHaveLength(2)
    const [v2, v1] = linhas()
    expect(within(v2).getByText('v2')).toBeInTheDocument()
    expect(within(v2).getByText('Vigente')).toBeInTheDocument()
    expect(within(v2).getByText('Reajuste do trimestre')).toBeInTheDocument()
    expect(within(v2).getByText('20/10/2026 15:30')).toBeInTheDocument()
    expect(within(v2).getByText('Ana Costa')).toBeInTheDocument()
    expect(within(v2).getByText('3 faixas')).toBeInTheDocument()
    expect(within(v1).getByText('v1')).toBeInTheDocument()
    expect(within(v1).queryByText('Vigente')).not.toBeInTheDocument()
    expect(within(v1).getByText('Cadastro inicial')).toBeInTheDocument()
    expect(within(v1).getByText('01/09/2026 10:00')).toBeInTheDocument()
    expect(within(v1).getByText('Maria Souza')).toBeInTheDocument()
    expect(within(v1).getByText('2 faixas')).toBeInTheDocument()
  })

  it('"Ver faixas da versão v1" consulta GET .../versoes/1 e mostra as faixas daquela versão; o botão passa a "Ocultar faixas da versão v1"', async () => {
    const user = usuarioRapido()
    const { chamadas } = renderizar()
    await waitFor(() => expect(tabela()).toBeInTheDocument())

    await user.click(within(dialogo()).getByRole('button', { name: 'Ver faixas da versão v1' }))

    const faixas = await within(dialogo()).findByRole('table', { name: 'Faixas da versão v1' })
    expect(within(faixas).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['De (R$)', 'Até (R$)', 'Alíquota (%)'])
    expect(valoresDasFaixas(faixas)).toEqual([
      [formatarMoeda(0), formatarMoeda(1000), formatarPercentual(0)],
      [formatarMoeda(1000.01), formatarMoeda(3000), formatarPercentual(2)],
    ])
    expect(gets(chamadas, `${ROTA_TABELA_1}/versoes/1`)).toHaveLength(1)
    expect(within(dialogo()).getByRole('button', { name: 'Ocultar faixas da versão v1' })).toBeInTheDocument()
  })

  it('"Ocultar faixas da versão v1" fecha as faixas; ver de novo não consulta outra vez', async () => {
    const user = usuarioRapido()
    const { chamadas } = renderizar()
    await waitFor(() => expect(tabela()).toBeInTheDocument())
    await user.click(within(dialogo()).getByRole('button', { name: 'Ver faixas da versão v1' }))
    await within(dialogo()).findByRole('table', { name: 'Faixas da versão v1' })

    await user.click(within(dialogo()).getByRole('button', { name: 'Ocultar faixas da versão v1' }))
    expect(within(dialogo()).queryByRole('table', { name: 'Faixas da versão v1' })).not.toBeInTheDocument()

    await user.click(within(dialogo()).getByRole('button', { name: 'Ver faixas da versão v1' }))
    expect(await within(dialogo()).findByRole('table', { name: 'Faixas da versão v1' })).toBeInTheDocument()
    expect(gets(chamadas, `${ROTA_TABELA_1}/versoes/1`)).toHaveLength(1)
  })

  it('as faixas de mais de uma versão podem ficar abertas ao mesmo tempo', async () => {
    const user = usuarioRapido()
    renderizar()
    await waitFor(() => expect(tabela()).toBeInTheDocument())

    await user.click(within(dialogo()).getByRole('button', { name: 'Ver faixas da versão v2' }))
    await user.click(within(dialogo()).getByRole('button', { name: 'Ver faixas da versão v1' }))

    expect(await within(dialogo()).findByRole('table', { name: 'Faixas da versão v2' })).toBeInTheDocument()
    expect(await within(dialogo()).findByRole('table', { name: 'Faixas da versão v1' })).toBeInTheDocument()
  })

  it('falha ao consultar as faixas de uma versão: alerta com a mensagem da API, sem fechar o histórico', async () => {
    const user = usuarioRapido()
    renderizar({}, { [`GET ${ROTA_TABELA_1}/versoes/1`]: () => respostaErro(404, 'Versão não encontrada.') })
    await waitFor(() => expect(tabela()).toBeInTheDocument())

    await user.click(within(dialogo()).getByRole('button', { name: 'Ver faixas da versão v1' }))

    expect(await within(dialogo()).findByRole('alert')).toHaveTextContent('Versão não encontrada.')
    expect(tabela()).toBeInTheDocument()
  })

  it('somente leitura: não há ações de editar ou excluir versões', async () => {
    renderizar()
    await waitFor(() => expect(tabela()).toBeInTheDocument())

    const botoes = within(dialogo())
      .getAllByRole('button')
      .map((b) => b.textContent?.trim() || b.getAttribute('aria-label'))
    expect(botoes.filter((nome) => /editar|excluir|apagar|remover/i.test(nome ?? ''))).toEqual([])
  })

  it('sem versões: "Nenhuma versão registrada." no lugar da tabela', async () => {
    renderizar({}, { [`GET ${ROTA_TABELA_1}/historico`]: () => respostaJson([]) })

    expect(await within(dialogo()).findByText('Nenhuma versão registrada.')).toBeInTheDocument()
    expect(within(dialogo()).queryByRole('table', { name: 'Versões' })).not.toBeInTheDocument()
  })

  it('erro no histórico: alerta com a mensagem da API e "Tentar novamente" consulta de novo', async () => {
    const user = usuarioRapido()
    let falhar = true
    const { chamadas } = renderizar(
      {},
      { [`GET ${ROTA_TABELA_1}/historico`]: () => (falhar ? respostaErro(500, 'Falha ao consultar o histórico.') : respostaJson(historicoFaixasApi())) },
    )

    expect(await within(dialogo()).findByRole('alert')).toHaveTextContent('Falha ao consultar o histórico.')
    falhar = false
    await user.click(within(dialogo()).getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => expect(tabela()).toBeInTheDocument())
    expect(gets(chamadas, `${ROTA_TABELA_1}/historico`)).toHaveLength(2)
  })

  it('"Fechar" e Esc chamam onFechar', async () => {
    const user = usuarioRapido()
    const { onFechar } = renderizar()
    await waitFor(() => expect(tabela()).toBeInTheDocument())

    await user.click(within(dialogo()).getByRole('button', { name: 'Fechar' }))
    await user.keyboard('{Escape}')

    expect(onFechar).toHaveBeenCalledTimes(2)
  })
})

const INATIVA_100 = paraTabelaFaixas(TABELA_COMERCIAL_100_INATIVA_API)
const EXCLUIDO_101 = paraTabelaFaixas(TABELA_EXCLUIDO_101_API)
const ROTA = '/api/ped/faixas'
const COLUNAS_COM_ACAO = ['Versão', 'Ação', 'Motivo', 'Data', 'Autor', 'Faixas', 'Ações']
const COLUNAS_SEM_ACAO = ['Versão', 'Motivo', 'Data', 'Autor', 'Faixas', 'Ações']

/**
 * Proposta "faixa geral e situação" (12/11/2026), seção 7: com `acao` nas linhas, o histórico mostra
 * a coluna "Ação" (Cadastro, Alteração das faixas, Inativação, Reativação; linha sem `acao` =
 * alteração das faixas). Inativação e reativação não criam versão nem têm faixas próprias: essas
 * linhas não têm o botão "Ver faixas da versão vN".
 *
 * Contrato final (F8.12*): quinta ação, `exclusao` ("Exclusão"), que também não é versão (sem "Ver
 * faixas da versão"); as linhas de inativação/reativação/exclusão vêm com `vigente: false` (sem a
 * etiqueta "Vigente") e "quantidade de faixas" `null` ("—"); a data `2026-11-10 08:00:00-04:00`
 * aparece como "10/11/2026 08:00".
 */
describe('F8.5 — DialogoHistoricoFaixas: coluna "Ação" e linhas de inativação/reativação', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  function renderizar(tabela = INATIVA_100, rotas: Record<string, RotaFalsa> = {}) {
    const chamadas = simularApi(fetchFalso, {
      [`GET ${ROTA}/6/historico`]: () => respostaJson(historicoComAcaoFaixasApi()),
      [`GET ${ROTA}/6/versoes/2`]: () => respostaJson({ versao: 2, faixas: TABELA_COMERCIAL_100_INATIVA_API.faixas }),
      [`GET ${ROTA}/1/historico`]: () => respostaJson(historicoFaixasApi()),
      [`GET ${ROTA}/1/versoes/2`]: () => respostaJson(versaoFaixasApi(2)),
      [`GET ${ROTA}/4/historico`]: () => respostaJson(historicoExcluidaFaixasApi()),
      [`GET ${ROTA}/4/versoes/3`]: () => respostaJson({ versao: 3, faixas: TABELA_EXCLUIDO_101_API.faixas }),
      ...rotas,
    })
    render(<DialogoHistoricoFaixas tabela={tabela} onFechar={vi.fn()} />)
    return chamadas
  }

  const dialogo = () => screen.getByRole('dialog', { name: 'Histórico de versões' })
  const tabelaVersoes = () => within(dialogo()).getByRole('table', { name: 'Versões' })
  const linhas = () => within(tabelaVersoes()).getAllByRole('row').slice(1)
  const celulaAcao = (linha: HTMLElement) => within(linha).getAllByRole('cell')[1]
  const gets = (chamadas: ChamadaRegistrada[], caminho: string) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === caminho)

  it('com "acao" nas linhas: coluna "Ação" depois de "Versão", com Inativação, Alteração das faixas e Cadastro', async () => {
    renderizar()

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    expect(within(tabelaVersoes()).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(COLUNAS_COM_ACAO)
    expect(linhas().map((linha) => celulaAcao(linha).textContent)).toEqual(['Inativação', 'Alteração das faixas', 'Cadastro'])
    expect(linhas()[0]).toHaveTextContent('Filial passou a usar outra régua')
    expect(linhas()[0]).toHaveTextContent('10/11/2026 08:00')
    expect(linhas()[0]).toHaveTextContent('Ana Costa')
  })

  it('a linha de inativação não tem "Ver faixas da versão"; as de alteração e cadastro têm', async () => {
    renderizar()

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    const [inativacao, alteracao, cadastro] = linhas()
    expect(within(inativacao).queryByRole('button', { name: /Ver faixas da versão/ })).not.toBeInTheDocument()
    expect(within(alteracao).getByRole('button', { name: 'Ver faixas da versão v2' })).toBeInTheDocument()
    expect(within(cadastro).getByRole('button', { name: 'Ver faixas da versão v1' })).toBeInTheDocument()
  })

  it('"Ver faixas da versão v2" na linha de alteração consulta e mostra as faixas, mesmo com a linha de inativação da mesma versão acima', async () => {
    const user = usuarioRapido()
    const chamadas = renderizar()
    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    await user.click(within(linhas()[1]).getByRole('button', { name: 'Ver faixas da versão v2' }))

    expect(await within(dialogo()).findByRole('table', { name: 'Faixas da versão v2' })).toBeInTheDocument()
    expect(gets(chamadas, `${ROTA}/6/versoes/2`)).toHaveLength(1)
  })

  it('linha de reativação mostra "Reativação" e não tem "Ver faixas da versão"; linha sem "acao" entre as demais mostra "Alteração das faixas"', async () => {
    const [inativacao, alteracao, cadastro] = historicoComAcaoFaixasApi()
    const { acao: _acao, ...semAcao } = alteracao
    renderizar(INATIVA_100, {
      [`GET ${ROTA}/6/historico`]: () =>
        respostaJson([
          { ...inativacao, acao: 'reativacao', motivo: 'Voltou a valer para a filial', data: '2026-11-12 09:00:00' },
          semAcao,
          cadastro,
        ]),
    })

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    expect(linhas().map((linha) => celulaAcao(linha).textContent)).toEqual(['Reativação', 'Alteração das faixas', 'Cadastro'])
    expect(within(linhas()[0]).queryByRole('button', { name: /Ver faixas da versão/ })).not.toBeInTheDocument()
  })

  it('linha de inativação no formato final (vigente false, sem quantidade, data com fuso): sem "Vigente", "—" em Faixas e data dd/mm/aaaa hh:mm', async () => {
    renderizar()

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    const [inativacao] = linhas()
    const celulas = within(inativacao).getAllByRole('cell')
    expect(within(inativacao).queryByText('Vigente')).not.toBeInTheDocument()
    expect(celulas[3]).toHaveTextContent('10/11/2026 08:00')
    expect(celulas[5]).toHaveTextContent('—')
    expect(inativacao).not.toHaveTextContent(/inválida/i)
  })

  it('histórico de faixa já excluída: "Exclusão" na linha mais recente, sem "Ver faixas da versão"; as versões continuam com o botão', async () => {
    renderizar(EXCLUIDO_101)

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    expect(within(tabelaVersoes()).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(COLUNAS_COM_ACAO)
    expect(linhas().map((linha) => celulaAcao(linha).textContent)).toEqual(['Exclusão', 'Alteração das faixas', 'Cadastro'])
    const [exclusao, alteracao, cadastro] = linhas()
    expect(within(exclusao).queryByRole('button', { name: /Ver faixas da versão/ })).not.toBeInTheDocument()
    expect(within(exclusao).queryByText('Vigente')).not.toBeInTheDocument()
    expect(exclusao).toHaveTextContent('Dashboard encerrado em 2025')
    expect(exclusao).toHaveTextContent('12/11/2026 14:05')
    expect(within(exclusao).getAllByRole('cell')[5]).toHaveTextContent('—')
    expect(within(alteracao).getByRole('button', { name: 'Ver faixas da versão v3' })).toBeInTheDocument()
    expect(within(cadastro).getByRole('button', { name: 'Ver faixas da versão v1' })).toBeInTheDocument()
  })

  it('"Ver faixas da versão v3" na linha de alteração abaixo da exclusão consulta a versão uma vez', async () => {
    const user = usuarioRapido()
    const chamadas = renderizar(EXCLUIDO_101)
    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    await user.click(within(linhas()[1]).getByRole('button', { name: 'Ver faixas da versão v3' }))

    expect(await within(dialogo()).findByRole('table', { name: 'Faixas da versão v3' })).toBeInTheDocument()
    expect(gets(chamadas, `${ROTA}/4/versoes/3`)).toHaveLength(1)
  })

  it('sem "acao" em nenhuma linha (formato atual da API), a coluna "Ação" não aparece', async () => {
    renderizar(COMERCIAL_101)

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    expect(within(tabelaVersoes()).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(COLUNAS_SEM_ACAO)
  })

  it('mesma versão em linhas de reativação, inativação e alteração: "Ver faixas" da alteração abre só essa linha e consulta a versão uma só vez, também ao reabrir', async () => {
    const user = usuarioRapido()
    const [inativacao, alteracao, cadastro] = historicoComAcaoFaixasApi()
    const chamadas = renderizar(INATIVA_100, {
      [`GET ${ROTA}/6/historico`]: () =>
        respostaJson([
          { ...inativacao, acao: 'reativacao', motivo: 'Voltou a valer para a filial', data: '2026-11-12 09:00:00' },
          inativacao,
          alteracao,
          cadastro,
        ]),
    })
    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())
    expect(linhas()).toHaveLength(4)

    const botao = within(linhas()[2]).getByRole('button', { name: 'Ver faixas da versão v2' })
    await user.click(botao)

    const faixasV2 = await within(dialogo()).findAllByRole('table', { name: 'Faixas da versão v2' })
    /** Linhas do corpo da tabela "Versões", sem as linhas da tabela de faixas aninhada. */
    const linhasProprias = () => linhas().filter((linha) => linha.closest('table') === tabelaVersoes())
    expect(faixasV2).toHaveLength(1)
    // Só uma linha de detalhes, logo abaixo da linha de alteração; reativação e inativação seguem fechadas.
    const todas = linhasProprias()
    expect(todas).toHaveLength(5)
    expect(within(todas[3]).getByRole('table', { name: 'Faixas da versão v2' })).toBe(faixasV2[0])
    expect(within(todas[0]).queryByRole('table')).not.toBeInTheDocument()
    expect(within(todas[1]).queryByRole('table')).not.toBeInTheDocument()
    expect(within(todas[2]).getByRole('button', { name: 'Ocultar faixas da versão v2' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(todas[4]).getByRole('button', { name: 'Ver faixas da versão v1' })).toHaveAttribute('aria-expanded', 'false')
    expect(gets(chamadas, `${ROTA}/6/versoes/2`)).toHaveLength(1)

    await user.click(within(todas[2]).getByRole('button', { name: 'Ocultar faixas da versão v2' }))
    expect(within(dialogo()).queryByRole('table', { name: 'Faixas da versão v2' })).not.toBeInTheDocument()
    expect(linhasProprias()).toHaveLength(4)

    await user.click(within(linhas()[2]).getByRole('button', { name: 'Ver faixas da versão v2' }))
    expect(await within(dialogo()).findAllByRole('table', { name: 'Faixas da versão v2' })).toHaveLength(1)
    expect(gets(chamadas, `${ROTA}/6/versoes/2`)).toHaveLength(1)
    expect(gets(chamadas, `${ROTA}/6/versoes/1`)).toHaveLength(0)
  })
})

const SEM_VALOR = '—'

/**
 * D2 — Histórico de versões com os nulos do contrato real (resposta do back-end de 25/11/2026,
 * `docs/backend/FRONT-resposta-verificacao-swagger-2026-11-25.md`).
 *
 * Regra de exibição (padrão do projeto para dado ausente, o mesmo "—" da coluna Faixas):
 * - `motivo` null (cadastro da versão 1 sem motivo): a célula "Motivo" mostra "—";
 * - `versao` null: a célula "Versão" mostra "—" (nunca "vnull") e a linha **não** oferece
 *   "Ver faixas da versão …" (não há versão para consultar), mesmo numa linha de cadastro/alteração;
 * - `"quantidade de faixas"` null (inativação, reativação, exclusão): "—" na coluna Faixas (já era assim).
 * O histórico não é rejeitado: não aparece erro nem "Tentar novamente".
 *
 * Colunas com ação: Versão (0), Ação (1), Motivo (2), Data (3), Autor (4), Faixas (5), Ações (6).
 */
describe('F8.5 — DialogoHistoricoFaixas: motivo e versão nulos (D2)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  function renderizar(historico: RotaFalsa = () => respostaJson(historicoComNulosFaixasApi())) {
    const chamadas = simularApi(fetchFalso, {
      [`GET ${ROTA}/1/historico`]: historico,
      [`GET ${ROTA}/1/versoes/1`]: () => respostaJson(versaoFaixasApi(1)),
    })
    render(<DialogoHistoricoFaixas tabela={COMERCIAL_101} onFechar={vi.fn()} />)
    return chamadas
  }

  const dialogo = () => screen.getByRole('dialog', { name: 'Histórico de versões' })
  const tabelaVersoes = () => within(dialogo()).getByRole('table', { name: 'Versões' })
  const linhas = () => within(tabelaVersoes()).getAllByRole('row').slice(1)
  const celulas = (linha: HTMLElement) => within(linha).getAllByRole('cell')

  it('mostra o histórico (sem erro) com as três linhas: Reativação, Inativação e Cadastro', async () => {
    renderizar()

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    expect(linhas().map((linha) => celulas(linha)[1].textContent)).toEqual(['Reativação', 'Inativação', 'Cadastro'])
    expect(within(dialogo()).queryByRole('alert')).not.toBeInTheDocument()
    expect(within(dialogo()).queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument()
  })

  it('cadastro da versão 1 sem motivo: "—" em Motivo; versão, vigente, data, autor, "2 faixas" e "Ver faixas da versão v1"', async () => {
    renderizar()

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    const cadastro = linhas()[2]
    const [versao, , motivo, data, autor, faixas] = celulas(cadastro)
    expect(versao).toHaveTextContent('v1')
    expect(within(versao).getByText('Vigente')).toBeInTheDocument()
    expect(motivo).toHaveTextContent(new RegExp(`^${SEM_VALOR}$`))
    expect(data).toHaveTextContent('01/11/2026 08:00')
    expect(autor).toHaveTextContent('Maria Souza')
    expect(faixas).toHaveTextContent('2 faixas')
    expect(within(cadastro).getByRole('button', { name: 'Ver faixas da versão v1' })).toBeInTheDocument()
    expect(cadastro).not.toHaveTextContent(/null/)
  })

  it('linha com versão null: "—" em Versão (nunca "vnull") e sem "Ver faixas da versão"', async () => {
    renderizar()

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    const inativacao = linhas()[1]
    expect(celulas(inativacao)[0]).toHaveTextContent(new RegExp(`^${SEM_VALOR}$`))
    expect(celulas(inativacao)[2]).toHaveTextContent('Filial fechada para reforma')
    expect(celulas(inativacao)[5]).toHaveTextContent(new RegExp(`^${SEM_VALOR}$`))
    expect(within(inativacao).queryByRole('button', { name: /Ver faixas da versão/ })).not.toBeInTheDocument()
    expect(inativacao).not.toHaveTextContent(/null/)
  })

  it('linha de alteração com versão null: "—" em Versão e sem "Ver faixas da versão" (não há versão para consultar)', async () => {
    const [, alteracao, cadastro] = historicoComAcaoFaixasApi()
    const chamadas = renderizar(() => respostaJson([{ ...alteracao, versao: null }, cadastro]))

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    const [linhaAlteracao, linhaCadastro] = linhas()
    expect(celulas(linhaAlteracao)[1]).toHaveTextContent('Alteração das faixas')
    expect(celulas(linhaAlteracao)[0]).toHaveTextContent(new RegExp(`^${SEM_VALOR}(Vigente)?$`))
    expect(linhaAlteracao).not.toHaveTextContent(/null/)
    expect(within(linhaAlteracao).queryByRole('button', { name: /Ver faixas da versão/ })).not.toBeInTheDocument()
    expect(within(linhaCadastro).getByRole('button', { name: 'Ver faixas da versão v1' })).toBeInTheDocument()
    expect(chamadas.filter((c) => c.caminho.includes('/versoes/'))).toHaveLength(0)
  })

  it('reativação sem quantidade de faixas: "—" em Faixas e sem "Ver faixas da versão"', async () => {
    renderizar()

    await waitFor(() => expect(tabelaVersoes()).toBeInTheDocument())

    const reativacao = linhas()[0]
    expect(celulas(reativacao)[5]).toHaveTextContent(new RegExp(`^${SEM_VALOR}$`))
    expect(within(reativacao).queryByRole('button', { name: /Ver faixas da versão/ })).not.toBeInTheDocument()
  })
})
