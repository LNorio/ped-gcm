import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, corpoDaChamada, respostaErro, respostaJson, simularApi, type RotaFalsa } from '../../test/apiFalsa'
import { respostaDadosExternosApi } from '../../test/dadosExternosFalsos'
import {
  DASHBOARD_GERENTES_API,
  dadosExternosParaDashboardApi,
  dashboardsApi,
  detalheDashboardApi,
  indicadoresParaDashboardApi,
  respostaGravacaoApi,
  rotaListarDashboards,
  rotaVinculos,
} from '../../test/dashboardsFalsos'
import { respostaIndicadoresApi } from '../../test/indicadoresFalsos'
import { escolherAcao, rotuloAcoesDashboard } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'
import { type Usuario, usuarioRapido } from '../../test/usuario'

const ROTA = '/api/ped/dashboards'
const ROTA_METODOS = 'GET /api/ped/metodos-pontuacao'
const ROTULO_METODO = 'Método de pontuação'

const METODOS_API = [
  { codigo: 'padrao', nome: 'Padrão', disponivel: true },
  { codigo: 'ponderado', nome: 'Ponderado por peso', disponivel: true },
  { codigo: 'antigo', nome: 'Antigo', disponivel: false },
]

/**
 * F7.16 (alterado em 30/11/2026) — lista de métodos de pontuação vinda de `GET /api/ped/metodos-pontuacao`
 * (integração: página + formulário + serviço, só a rede simulada; Swagger de produção 2026-11-30d).
 *
 * - Ao abrir o formulário (cadastro e edição), a página consulta a rota junto com as demais listas; o select
 *   "Método de pontuação" mostra os métodos disponíveis (`nome`/`codigo`), sem os de `disponivel: false`.
 * - Se a chamada falhar (rede, `404` antes do deploy, `500` ou resposta inválida), usa a lista alternativa
 *   (só "Padrão"), sem bloquear o formulário e sem mostrar erro das listas.
 * - Alterado em 01/12/2026: resposta `200` sem nenhum método disponível (lista vazia ou todos `disponivel: false`)
 *   também usa a lista alternativa, sem erro na tela (decisão do orquestrador: não bloquear o cadastro por uma
 *   resposta vazia). Com ao menos um disponível, continua só a lista da API.
 */
describe('F7.16 — Métodos de pontuação da API no formulário de dashboard (integração: /dashboards)', () => {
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

  /** `rotaMetodos` ausente = rota não simulada (o `simularApi` responde 404, como antes do deploy). */
  function simularSessao(rotaMetodos?: RotaFalsa, metodoDoDetalhe = 'padrao') {
    const acesso = acessoApi({ perfil: 'validador', 'todas as filiais': true, filiais: FILIAIS_API })
    const lista = dashboardsApi()
    const rotas: Record<string, RotaFalsa> = {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      [`GET ${ROTA}`]: rotaListarDashboards(() => lista),
      [`GET ${ROTA}/2`]: () => respostaJson({ ...detalheDashboardApi(DASHBOARD_GERENTES_API), 'metodo de pontuacao': metodoDoDetalhe }),
      [`GET ${ROTA}/2/tarefas`]: () => respostaJson([]),
      'GET /api/ped/indicadores-cadastro': () => respostaJson(respostaIndicadoresApi(indicadoresParaDashboardApi())),
      'GET /api/ped/dados-externos-cadastro': () => respostaJson(respostaDadosExternosApi(dadosExternosParaDashboardApi())),
      'GET /api/ped/vinculos': rotaVinculos(),
      [`PUT ${ROTA}/2`]: () => respostaJson(respostaGravacaoApi(DASHBOARD_GERENTES_API, null)),
    }
    if (rotaMetodos) rotas[ROTA_METODOS] = rotaMetodos
    return simularApi(fetchFalso, rotas)
  }

  async function abrirCadastro(user: Usuario) {
    renderizarApp('/dashboards')
    await screen.findByRole('table', { name: 'Dashboards' })
    await user.click(screen.getByRole('button', { name: 'Novo dashboard' }))
    const dialogo = screen.getByRole('dialog', { name: 'Novo dashboard' })
    await waitFor(() => expect(within(dialogo).queryByText('Carregando dados do formulário…')).not.toBeInTheDocument())
    return dialogo
  }

  async function abrirEdicaoGerentes(user: Usuario) {
    renderizarApp('/dashboards')
    await screen.findByRole('table', { name: 'Dashboards' })
    await escolherAcao(user, rotuloAcoesDashboard('PED Gerentes'), 'Editar')
    const dialogo = screen.getByRole('dialog', { name: 'Editar dashboard' })
    await waitFor(() => expect(within(dialogo).getByRole('textbox', { name: 'Nome do dashboard' })).toHaveValue('PED Gerentes'))
    await waitFor(() => expect(within(dialogo).queryByText('Carregando dados do formulário…')).not.toBeInTheDocument())
    return dialogo
  }

  const rotulos = (dialogo: HTMLElement) =>
    within(within(dialogo).getByRole('combobox', { name: ROTULO_METODO }))
      .getAllByRole('option')
      .map((opcao) => opcao.textContent)

  it('cadastro: consulta a rota ao abrir e mostra os métodos disponíveis da API', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao(() => respostaJson(METODOS_API))

    const dialogo = await abrirCadastro(user)

    await waitFor(() => expect(rotulos(dialogo)).toEqual(['Padrão', 'Ponderado por peso']))
    expect(chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/metodos-pontuacao').length).toBeGreaterThan(0)
    expect(within(dialogo).getByRole('combobox', { name: ROTULO_METODO })).toHaveValue('padrao')
  })

  it('edição: escolher um método da API e salvar envia o código no PUT', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao(() => respostaJson(METODOS_API))
    const dialogo = await abrirEdicaoGerentes(user)

    await waitFor(() => expect(rotulos(dialogo)).toEqual(['Padrão', 'Ponderado por peso']))
    await user.selectOptions(within(dialogo).getByRole('combobox', { name: ROTULO_METODO }), 'Ponderado por peso')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => expect(chamadas.filter((c) => c.metodo === 'PUT')).toHaveLength(1))
    expect(corpoDaChamada(chamadas.filter((c) => c.metodo === 'PUT')[0])).toMatchObject({ 'metodo de pontuacao': 'ponderado' })
  })

  it('edição: método gravado com disponivel false aparece como "{código} (indisponível)"', async () => {
    const user = usuarioRapido()
    simularSessao(() => respostaJson(METODOS_API), 'antigo')
    const dialogo = await abrirEdicaoGerentes(user)

    await waitFor(() => expect(rotulos(dialogo)).toEqual(['Padrão', 'Ponderado por peso', 'antigo (indisponível)']))
  })

  it.each<[string, RotaFalsa | undefined]>([
    ['404 (rota ainda não publicada)', undefined],
    ['500', () => respostaErro(500)],
    ['resposta inválida', () => respostaJson({ metodos: 'padrao' })],
    ['erro de rede', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('falha na consulta (%s): usa a lista alternativa, sem bloquear o formulário', async (_caso, rota) => {
    const user = usuarioRapido()
    simularSessao(rota)

    const dialogo = await abrirCadastro(user)

    expect(rotulos(dialogo)).toEqual(['Padrão'])
    expect(within(dialogo).getByRole('textbox', { name: 'Nome do dashboard' })).toBeEnabled()
    expect(within(dialogo).queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument()
    expect(within(dialogo).queryByText('Resposta inválida do servidor.')).not.toBeInTheDocument()
    expect(within(dialogo).queryByText('Não foi possível conectar ao servidor.')).not.toBeInTheDocument()
  })

  describe('resposta 200 sem nenhum método disponível (alterado em 01/12/2026)', () => {
    const TODOS_INDISPONIVEIS = [
      { codigo: 'padrao', nome: 'Padrão', disponivel: false },
      { codigo: 'antigo', nome: 'Antigo', disponivel: false },
    ]

    it.each<[string, unknown[]]>([
      ['lista vazia', []],
      ['todos com disponivel false', TODOS_INDISPONIVEIS],
    ])('cadastro (%s): usa a lista alternativa, sem bloquear o formulário e sem erro', async (_caso, corpo) => {
      const user = usuarioRapido()
      simularSessao(() => respostaJson(corpo))

      const dialogo = await abrirCadastro(user)

      await waitFor(() => expect(rotulos(dialogo)).toEqual(['Padrão']))
      expect(within(dialogo).getByRole('combobox', { name: ROTULO_METODO })).toHaveValue('padrao')
      expect(within(dialogo).getByRole('textbox', { name: 'Nome do dashboard' })).toBeEnabled()
      expect(within(dialogo).queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument()
      expect(within(dialogo).queryByText('Escolha um método de pontuação disponível.')).not.toBeInTheDocument()
    })

    it.each<[string, unknown[]]>([
      ['lista vazia', []],
      ['todos com disponivel false', TODOS_INDISPONIVEIS],
    ])('edição (%s): salvar o dashboard com "padrao" envia o PUT com "padrao"', async (_caso, corpo) => {
      const user = usuarioRapido()
      const chamadas = simularSessao(() => respostaJson(corpo))
      const dialogo = await abrirEdicaoGerentes(user)

      await waitFor(() => expect(rotulos(dialogo)).toEqual(['Padrão']))
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

      await waitFor(() => expect(chamadas.filter((c) => c.metodo === 'PUT')).toHaveLength(1))
      expect(corpoDaChamada(chamadas.filter((c) => c.metodo === 'PUT')[0])).toMatchObject({ 'metodo de pontuacao': 'padrao' })
      expect(within(dialogo).queryByText('Escolha um método de pontuação disponível.')).not.toBeInTheDocument()
    })
  })
})
