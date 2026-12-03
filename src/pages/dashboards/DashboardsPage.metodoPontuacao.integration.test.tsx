import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, corpoDaChamada, respostaJson, simularApi, type ChamadaRegistrada, type RotaFalsa } from '../../test/apiFalsa'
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
  type DashboardApiFalso,
} from '../../test/dashboardsFalsos'
import { respostaIndicadoresApi } from '../../test/indicadoresFalsos'
import { escolherAcao, rotuloAcoesDashboard } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'
import { type Usuario, usuarioRapido } from '../../test/usuario'

const ROTA = '/api/ped/dashboards'
const ROTA_METODOS = 'GET /api/ped/metodos-pontuacao'
const ROTULO_METODO = 'Método de pontuação'
const ERRO_METODO_INDISPONIVEL = 'Escolha um método de pontuação disponível.'
/** Código de um método que deixou de existir no back-end. */
const METODO_REMOVIDO = 'regressiva_2025'

const METODOS_API = [
  { codigo: 'padrao', nome: 'Padrão', disponivel: true },
  { codigo: 'ponderado', nome: 'Ponderado por peso', disponivel: true },
  { codigo: 'antigo', nome: 'Antigo', disponivel: false },
]

/**
 * F7.16 — Método de pontuação do dashboard (integração: página + formulário + hook + serviço, só a rede
 * simulada). Contrato: A-08 do back-end, Swagger de produção de 26/11/2026 — `"metodo de pontuacao"` (texto
 * ou `null`) na listagem e no detalhe; opcional no POST, no PUT e na `previa-tarefa`; código inválido = `400`
 * "metodo de pontuacao invalido: use um destes: padrao".
 *
 * Alterado em 30/11/2026 — lista de métodos vinda de `GET /api/ped/metodos-pontuacao` (Swagger de produção
 * 2026-11-30d):
 * - Ao abrir o formulário (cadastro e edição), a página consulta a rota junto com as demais listas; o select
 *   "Método de pontuação" mostra os métodos disponíveis (`nome`/`codigo`), sem os de `disponivel: false`.
 * - Se a chamada falhar (rede, `404` antes do deploy, `500` ou resposta inválida), usa a lista alternativa
 *   (só "Padrão"), sem bloquear o formulário e sem mostrar erro das listas.
 * - Alterado em 01/12/2026: resposta `200` sem nenhum método disponível (lista vazia ou todos `disponivel: false`)
 *   também usa a lista alternativa, sem erro na tela (decisão do orquestrador: não bloquear o cadastro por uma
 *   resposta vazia). Com ao menos um disponível, continua só a lista da API.
 *
 * Cobertos em outros arquivos: a prévia e o POST com `"metodo de pontuacao": "padrao"` (corpo exato do fluxo
 * completo de `DashboardsPage.cadastro.integration.test.tsx`); o PUT com "padrao" a partir de um detalhe sem o
 * campo (corpo exato de `DashboardsPage.edicao.integration.test.tsx`); "Padrão" já selecionado, o `null` do
 * detalhe e o `400` do back-end mostrado como os demais erros da gravação (`FormularioDashboard.metodoPontuacao.test.tsx`).
 */
describe('F7.16 — Método de pontuação do dashboard e lista de métodos da API (integração: /dashboards)', () => {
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

  /**
   * `rotaMetodos` ausente = rota não simulada (o `simularApi` responde 404, como antes do deploy, e a tela usa a
   * lista alternativa); `lista` = listagem de dashboards (padrão: a dos falsos).
   */
  function simularSessao(rotaMetodos?: RotaFalsa, metodoDoDetalhe = 'padrao', lista: DashboardApiFalso[] = dashboardsApi()) {
    const acesso = acessoApi({ perfil: 'validador', 'todas as filiais': true, filiais: FILIAIS_API })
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

  const puts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'PUT')
  const metodo = (dialogo: HTMLElement) => within(dialogo).getByRole('combobox', { name: ROTULO_METODO })
  const opcaoSelecionada = (dialogo: HTMLElement) =>
    within(metodo(dialogo))
      .getAllByRole<HTMLOptionElement>('option')
      .find((opcao) => opcao.selected)?.textContent

  const rotulos = (dialogo: HTMLElement) =>
    within(within(dialogo).getByRole('combobox', { name: ROTULO_METODO }))
      .getAllByRole('option')
      .map((opcao) => opcao.textContent)

  it('listagem: dashboard com método fora da lista (indisponível) não impede a aba de carregar', async () => {
    simularSessao(undefined, 'padrao', dashboardsApi().map((d) => ({ ...d, 'metodo de pontuacao': d.id === 1 ? METODO_REMOVIDO : 'padrao' })))
    renderizarApp('/dashboards')

    const tabela = await screen.findByRole('table', { name: 'Dashboards' })

    expect(within(tabela).getByText('PED Comercial')).toBeInTheDocument()
    expect(screen.queryByText('Resposta inválida do servidor.')).not.toBeInTheDocument()
  })

  it('edição (lista alternativa): método indisponível — "{código} (indisponível)" selecionado; salvar mostra o erro e não faz o PUT; com "Padrão", o PUT leva "padrao"', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao(undefined, METODO_REMOVIDO)
    const dialogo = await abrirEdicaoGerentes(user)

    expect(metodo(dialogo)).toHaveValue(METODO_REMOVIDO)
    expect(opcaoSelecionada(dialogo)).toBe(`${METODO_REMOVIDO} (indisponível)`)

    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    expect(metodo(dialogo)).toHaveAccessibleDescription(expect.stringContaining(ERRO_METODO_INDISPONIVEL))
    expect(puts(chamadas)).toHaveLength(0)
    expect(screen.getByRole('dialog', { name: 'Editar dashboard' })).toBeInTheDocument()

    await user.selectOptions(metodo(dialogo), 'Padrão')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText('Dashboard atualizado.')).toBeInTheDocument()
    expect(puts(chamadas)).toHaveLength(1)
    expect(corpoDaChamada(puts(chamadas)[0])).toMatchObject({ 'metodo de pontuacao': 'padrao' })
  })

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

  it.each<[string, RotaFalsa | undefined]>([
    // A tela trata toda falha do serviço do mesmo jeito; os tipos de falha (403, 500, rede) estão em
    // dashboardsService.metodosPontuacao.test.ts.
    ['404 (rota ainda não publicada)', undefined],
    ['resposta inválida', () => respostaJson({ metodos: 'padrao' })],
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

    // As duas variações (lista vazia e todos indisponíveis) no cadastro e na edição estão em
    // FormularioDashboard.metodoPontuacao.test.tsx; aqui fica uma de cada pela tela.
    it('cadastro (todos com disponivel false): usa a lista alternativa, sem bloquear o formulário e sem erro', async () => {
      const user = usuarioRapido()
      simularSessao(() => respostaJson(TODOS_INDISPONIVEIS))

      const dialogo = await abrirCadastro(user)

      await waitFor(() => expect(rotulos(dialogo)).toEqual(['Padrão']))
      expect(within(dialogo).getByRole('combobox', { name: ROTULO_METODO })).toHaveValue('padrao')
      expect(within(dialogo).getByRole('textbox', { name: 'Nome do dashboard' })).toBeEnabled()
      expect(within(dialogo).queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument()
      expect(within(dialogo).queryByText('Escolha um método de pontuação disponível.')).not.toBeInTheDocument()
    })

    it('edição (lista vazia): salvar o dashboard com "padrao" envia o PUT com "padrao"', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao(() => respostaJson([]))
      const dialogo = await abrirEdicaoGerentes(user)

      await waitFor(() => expect(rotulos(dialogo)).toEqual(['Padrão']))
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

      await waitFor(() => expect(chamadas.filter((c) => c.metodo === 'PUT')).toHaveLength(1))
      expect(corpoDaChamada(chamadas.filter((c) => c.metodo === 'PUT')[0])).toMatchObject({ 'metodo de pontuacao': 'padrao' })
      expect(within(dialogo).queryByText('Escolha um método de pontuação disponível.')).not.toBeInTheDocument()
    })
  })
})
