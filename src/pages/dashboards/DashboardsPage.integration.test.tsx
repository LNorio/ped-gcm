import { screen, within, act, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../../services/sessao'
import {
  FILIAIS_API,
  acessoApi,
  cabecalhoDaChamada,
  respostaErro,
  respostaJson,
  simularApi,
  type ChamadaRegistrada,
} from '../../test/apiFalsa'
import { MENSAGEM_RESPOSTA_INVALIDA } from '../../services/api'
import {
  NOMES_DASHBOARDS,
  RESPOSTA_REAL_LISTAGEM_DASHBOARDS_API,
  RESPOSTA_REAL_LISTAGEM_DASHBOARDS_TAREFA_ENVIADA_API,
  dashboardsApi,
  rotaListarDashboards,
} from '../../test/dashboardsFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import userEvent from '@testing-library/user-event'

const ROTA = '/api/ped/dashboards'
const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'

describe('F7.2 — Listagem de dashboards (integração: /dashboards com Admin, Validador e Preenchedor)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function simularSessao(perfil: 'admin' | 'validador' | 'preenchedor', listar?: () => Response) {
    const acesso =
      perfil === 'preenchedor'
        ? acessoApi({ perfil, 'todas as filiais': false, filiais: [FILIAIS_API[1]] })
        : acessoApi({ perfil, 'todas as filiais': true, filiais: FILIAIS_API })
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      [`GET ${ROTA}`]: listar ?? rotaListarDashboards(dashboardsApi),
    })
  }

  it('Admin abre /dashboards: GET da listagem com o Bearer, sem query, e todas as linhas com as colunas do RF-47', async () => {
    const chamadas = simularSessao('admin')
    renderizarApp('/dashboards')

    const tabela = await screen.findByRole('table', { name: 'Dashboards' })

    expect(screen.getByRole('heading', { level: 1, name: 'Dashboards' })).toBeInTheDocument()
    for (const nome of NOMES_DASHBOARDS) expect(within(tabela).getByText(nome)).toBeInTheDocument()
    const get = chamadas.find((c) => c.metodo === 'GET' && c.caminho === ROTA)!
    expect(cabecalhoDaChamada(get, 'Authorization')).toBe('Bearer token-salvo')
    expect(get.url.search).toBe('')
    expect(within(tabela).getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Dashboard',
      'Periodicidade',
      'Vínculo',
      'Indicadores',
      'Período atual',
      'Ações',
    ])

    const gerentes = within(tabela).getByText('PED Gerentes').closest('tr')!
    expect(within(gerentes).getByText('Mensal')).toBeInTheDocument()
    expect(within(gerentes).getByText('50 de 50 pts')).toBeInTheDocument()
    expect(within(gerentes).getByText('11/2026')).toBeInTheDocument()
    expect(within(gerentes).getByText('1 indicador com problema')).toBeInTheDocument()
    expect(screen.getByText('1 dashboard com indicador com problema. Corrija na aba Indicadores antes do encerramento.')).toBeInTheDocument()
  })

  it('resposta real da API com "tarefa bitrix" sem número (id null): a tabela carrega, sem "Resposta inválida do servidor." e com o rótulo "Aguardando envio ao Bitrix" no lugar do número', async () => {
    simularSessao('admin', () => respostaJson(RESPOSTA_REAL_LISTAGEM_DASHBOARDS_API))
    renderizarApp('/dashboards')

    const tabela = await screen.findByRole('table', { name: 'Dashboards' })

    const teste = within(tabela).getByText('teste').closest('tr')!
    expect(within(teste).getByText('Em construção (TI)')).toBeInTheDocument()
    expect(within(teste).getByText('Mensal')).toBeInTheDocument()
    expect(within(teste).getByText('100 de 100 pts')).toBeInTheDocument()
    expect(within(teste).getByText('Aguardando envio ao Bitrix')).toBeInTheDocument()
    expect(within(teste).queryByText(/^#/)).not.toBeInTheDocument()
    expect(screen.queryByText(MENSAGEM_RESPOSTA_INVALIDA)).not.toBeInTheDocument()
  })

  it('resposta real da API (06/11/2026) com o número da tarefa em texto ("328439", status "enviada"): a tabela carrega, sem "Resposta inválida do servidor.", e mostra "#328439"', async () => {
    simularSessao('admin', () => respostaJson(RESPOSTA_REAL_LISTAGEM_DASHBOARDS_TAREFA_ENVIADA_API))
    renderizarApp('/dashboards')

    const tabela = await screen.findByRole('table', { name: 'Dashboards' })

    const teste = within(tabela).getByText('teste').closest('tr')!
    expect(within(teste).getByText('Em construção (TI)')).toBeInTheDocument()
    expect(within(teste).getByText('Mensal')).toBeInTheDocument()
    expect(within(teste).getByText('100 de 100 pts')).toBeInTheDocument()
    expect(within(teste).getByText('#328439')).toBeInTheDocument()
    expect(within(teste).queryByText('Aguardando envio ao Bitrix')).not.toBeInTheDocument()
    expect(screen.queryByText(MENSAGEM_RESPOSTA_INVALIDA)).not.toBeInTheDocument()
  })

  it('número da tarefa em texto com espaços nas pontas aparece sem os espaços ("#328439"), junto dos demais dashboards', async () => {
    const [real] = RESPOSTA_REAL_LISTAGEM_DASHBOARDS_TAREFA_ENVIADA_API
    simularSessao('admin', () =>
      respostaJson([...dashboardsApi(), { ...real, id: 9, 'tarefa bitrix': { id: ' 328439 ', status: 'enviada', titulo: '[PED] Construir dashboard: teste' } }]),
    )
    renderizarApp('/dashboards')

    const tabela = await screen.findByRole('table', { name: 'Dashboards' })

    for (const nome of NOMES_DASHBOARDS) expect(within(tabela).getByText(nome)).toBeInTheDocument()
    const teste = within(tabela).getByText('teste').closest('tr')!
    expect(within(teste).getByText('#328439')).toBeInTheDocument()
    expect(within(teste).queryByText('Aguardando envio ao Bitrix')).not.toBeInTheDocument()
    expect(screen.queryByText(MENSAGEM_RESPOSTA_INVALIDA)).not.toBeInTheDocument()
  })

  it('número da tarefa em texto não numérico: a listagem mostra "Resposta inválida do servidor." (a resposta fora do formato continua rejeitada)', async () => {
    const [real] = RESPOSTA_REAL_LISTAGEM_DASHBOARDS_TAREFA_ENVIADA_API
    simularSessao('admin', () => respostaJson([{ ...real, 'tarefa bitrix': { id: 'abc', status: 'enviada', titulo: '[PED] Construir dashboard: teste' } }]))
    renderizarApp('/dashboards')

    expect(await screen.findByText(MENSAGEM_RESPOSTA_INVALIDA)).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Dashboards' })).not.toBeInTheDocument()
  })

  it('Validador vê a aba "Dashboards" ativa e a mesma listagem', async () => {
    simularSessao('validador')
    renderizarApp('/dashboards')

    const tabela = await screen.findByRole('table', { name: 'Dashboards' })

    expect(screen.getByText('Validador')).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Abas' })).getByRole('link', { name: /^Dashboards/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    for (const nome of NOMES_DASHBOARDS) expect(within(tabela).getByText(nome)).toBeInTheDocument()
  })

  it('Preenchedor não vê a aba Dashboards e, ao abrir /dashboards, volta ao Início sem consultar a listagem', async () => {
    const chamadas = simularSessao('preenchedor')
    renderizarApp('/dashboards')

    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    const abas = screen.getByRole('navigation', { name: 'Abas' })
    expect(within(abas).queryByRole('link', { name: /Dashboards/ })).not.toBeInTheDocument()
    expect(chamadas.filter((c) => c.caminho === ROTA)).toHaveLength(0)
  })

  it('500 na listagem: Aviso de erro com a mensagem da API e "Tentar novamente", sem a tabela', async () => {
    simularSessao('admin', () => respostaErro(500, 'Falha ao consultar os dashboards.'))
    renderizarApp('/dashboards')

    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao consultar os dashboards.')
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Dashboards' })).not.toBeInTheDocument()
  })

  it('401 na listagem encerra a sessão e volta ao login com "Sua sessão expirou. Entre novamente."', async () => {
    simularSessao('admin', () => respostaErro(401))
    renderizarApp('/dashboards')

    expect(await screen.findByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
    expect(obterToken()).toBeNull()
  })
})

const ATRASO_BUSCA_MS = 500

describe('F7.2 — Filtros da listagem de dashboards (integração: /dashboards)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  const configurarUsuario = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

  async function avancar(ms = ATRASO_BUSCA_MS) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }

  function simularSessao(perfil: 'admin' | 'validador' = 'admin') {
    const acesso = acessoApi({ perfil, 'todas as filiais': true, filiais: FILIAIS_API })
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      [`GET ${ROTA}`]: rotaListarDashboards(dashboardsApi),
    })
  }

  const gets = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === ROTA)
  const ultimoGet = (chamadas: ChamadaRegistrada[]) => gets(chamadas)[gets(chamadas).length - 1]

  async function abrirTela() {
    renderizarApp('/dashboards')
    return await screen.findByRole('table', { name: 'Dashboards' })
  }

  function opcaoSituacao(rotulo: string) {
    return within(screen.getByRole('listbox', { name: 'Situação' }))
      .getAllByRole('option')
      .find((opcao) => within(opcao).queryByText(rotulo) !== null)!
  }

  it('"Todas" começa selecionada', async () => {
    simularSessao()
    await abrirTela()

    expect(opcaoSituacao('Todas')).toHaveAttribute('aria-selected', 'true')
  })

  it('digitar o nome de um indicador consulta a API 500 ms após a última tecla e mostra só os dashboards devolvidos', async () => {
    const user = configurarUsuario()
    const chamadas = simularSessao()
    const tabela = await abrirTela()

    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'custo de frete')
    expect(gets(chamadas)).toHaveLength(1)
    await avancar()

    await waitFor(() => expect(gets(chamadas)).toHaveLength(2))
    expect(ultimoGet(chamadas).url.searchParams.get('busca')).toBe('custo de frete')
    await waitFor(() => expect(within(tabela).queryByText('PED Comercial')).not.toBeInTheDocument())
    expect(within(tabela).getByText('PED Gerentes')).toBeInTheDocument()
    expect(within(tabela).getByText('PED Logística')).toBeInTheDocument()
  })

  it('"Em construção/modificação (TI)" consulta na hora com situacao=construcao', async () => {
    const user = configurarUsuario()
    const chamadas = simularSessao()
    const tabela = await abrirTela()

    await user.click(opcaoSituacao('Em construção/modificação (TI)'))

    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('construcao'))
    await waitFor(() => expect(within(tabela).queryByText('PED Comercial')).not.toBeInTheDocument())
    expect(within(tabela).getByText('PED Supervisores')).toBeInTheDocument()
    expect(within(tabela).getByText('PED Logística')).toBeInTheDocument()
    expect(opcaoSituacao('Em construção/modificação (TI)')).toHaveAttribute('aria-selected', 'true')
  })

  it('"Com problemas" envia situacao=problemas e lista só os ativos com alerta', async () => {
    const user = configurarUsuario()
    const chamadas = simularSessao()
    const tabela = await abrirTela()

    await user.click(opcaoSituacao('Com problemas'))

    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('problemas'))
    await waitFor(() => expect(within(tabela).queryByText('PED Comercial')).not.toBeInTheDocument())
    expect(within(tabela).getByText('PED Gerentes')).toBeInTheDocument()
    expect(within(tabela).queryByText('PED Financeiro')).not.toBeInTheDocument()
  })

  it('"Ativos" e "Inativos" enviam a situação correspondente', async () => {
    const user = configurarUsuario()
    const chamadas = simularSessao('validador')
    const tabela = await abrirTela()

    await user.click(opcaoSituacao('Inativos'))
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('inativos'))
    await waitFor(() => expect(within(tabela).queryByText('PED Comercial')).not.toBeInTheDocument())
    expect(within(tabela).getByText('PED Financeiro')).toBeInTheDocument()

    await user.click(opcaoSituacao('Ativos'))
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('ativos'))
    await waitFor(() => expect(within(tabela).getByText('PED Comercial')).toBeInTheDocument())
    expect(within(tabela).queryByText('PED Financeiro')).not.toBeInTheDocument()
  })

  it('sem resultados para os filtros mostra "Nenhum dashboard encontrado para os filtros."; "Limpar filtros" volta à lista completa', async () => {
    const user = configurarUsuario()
    const chamadas = simularSessao()
    const tabela = await abrirTela()

    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'inexistente')
    await avancar()

    expect(await within(tabela).findByText('Nenhum dashboard encontrado para os filtros.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))

    await waitFor(() => expect(within(tabela).getByText('PED Comercial')).toBeInTheDocument())
    expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('')
    expect(ultimoGet(chamadas).url.search).toBe('')
  })
})
