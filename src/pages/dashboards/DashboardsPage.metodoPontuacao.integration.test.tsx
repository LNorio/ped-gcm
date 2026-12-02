import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, corpoDaChamada, respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import { respostaDadosExternosApi } from '../../test/dadosExternosFalsos'
import {
  DASHBOARD_GERENTES_API,
  DASHBOARD_SUPERVISORES_API,
  dadosExternosParaDashboardApi,
  dashboardsApi,
  detalheDashboardApi,
  indicadoresParaDashboardApi,
  previaTarefaApi,
  respostaGravacaoApi,
  rotaListarDashboards,
  rotaVinculos,
  tarefaBitrixGravacaoApi,
  type DashboardApiFalso,
} from '../../test/dashboardsFalsos'
import { respostaIndicadoresApi } from '../../test/indicadoresFalsos'
import { escolherAcao, rotuloAcoesDashboard } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'

const ROTA = '/api/ped/dashboards'
const ATRASO_PREVIA_MS = 500
const ROTULO_METODO = 'Método de pontuação'
const ERRO_METODO_INDISPONIVEL = 'Escolha um método de pontuação disponível.'
const MENSAGEM_METODO_INVALIDO = 'metodo de pontuacao invalido: use um destes: padrao'
/** Código de um método que deixou de existir no back-end. */
const METODO_REMOVIDO = 'regressiva_2025'

/**
 * F7.16 — Método de pontuação do dashboard (integração: página + formulário + hook + serviço, só a rede
 * simulada). Contrato: A-08 do back-end, Swagger de produção de 26/11/2026 — `"metodo de pontuacao"` (texto
 * ou `null`) na listagem e no detalhe; opcional no POST, no PUT e na `previa-tarefa`; código inválido = `400`
 * "metodo de pontuacao invalido: use um destes: padrao".
 *
 * - Cadastro: "Método de pontuação" começa em "Padrão"; a prévia e o POST levam `"metodo de pontuacao": "padrao"`.
 * - Edição: o campo vem do detalhe (`null` → "Padrão") e o PUT o devolve; código fora da lista aparece como
 *   "{código} (indisponível)" e barra o envio com "Escolha um método de pontuação disponível.".
 * - Os `400` do back-end aparecem no alerta do diálogo, que continua aberto.
 *
 * Alterado em 30/11/2026: estes testes não simulam `GET /api/ped/metodos-pontuacao` (o `simularApi` responde 404,
 * como antes do deploy), então cobrem a lista alternativa; a lista da API está em
 * `DashboardsPage.metodosDaApi.integration.test.tsx`.
 */
describe('F7.16 — Método de pontuação do dashboard (integração: /dashboards)', () => {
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

  interface Opcoes {
    lista?: DashboardApiFalso[]
    aoCriar?: () => Response
    aoEditar?: () => Response
    /** `"metodo de pontuacao"` do detalhe do PED Gerentes; `undefined` = chave ausente. */
    metodoDoDetalhe?: string | null
  }

  function simularSessao({ lista: listaInicial, aoCriar, aoEditar, metodoDoDetalhe }: Opcoes = {}) {
    const acesso = acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })
    let lista: DashboardApiFalso[] = listaInicial ?? dashboardsApi().filter((d) => d.id !== 3)
    const detalhe = { ...detalheDashboardApi(DASHBOARD_GERENTES_API) }
    if (metodoDoDetalhe !== undefined) detalhe['metodo de pontuacao'] = metodoDoDetalhe
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      [`GET ${ROTA}`]: rotaListarDashboards(() => lista),
      [`GET ${ROTA}/2`]: () => respostaJson(detalhe),
      [`GET ${ROTA}/2/tarefas`]: () => respostaJson([]),
      'GET /api/ped/indicadores-cadastro': () => respostaJson(respostaIndicadoresApi(indicadoresParaDashboardApi())),
      'GET /api/ped/dados-externos-cadastro': () => respostaJson(respostaDadosExternosApi(dadosExternosParaDashboardApi())),
      'GET /api/ped/vinculos': rotaVinculos(),
      [`POST ${ROTA}/previa-tarefa`]: (init) => {
        const { nome } = JSON.parse(String(init?.body)) as { nome: string }
        return respostaJson(previaTarefaApi(nome))
      },
      [`POST ${ROTA}`]: () => {
        if (aoCriar) return aoCriar()
        const novo = { ...DASHBOARD_SUPERVISORES_API, periodicidade: 'mensal' as const, 'metodo de pontuacao': 'padrao' }
        lista = [...lista, novo]
        return respostaJson(respostaGravacaoApi(novo, tarefaBitrixGravacaoApi('[PED] Construir dashboard: PED Supervisores')), 201)
      },
      [`PUT ${ROTA}/2`]: () => (aoEditar ? aoEditar() : respostaJson(respostaGravacaoApi({ ...DASHBOARD_GERENTES_API, 'metodo de pontuacao': 'padrao' }, null))),
    })
  }

  const posts = (chamadas: ChamadaRegistrada[], caminho: string) => chamadas.filter((c) => c.metodo === 'POST' && c.caminho === caminho)
  const puts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'PUT')
  const metodo = (dialogo: HTMLElement) => within(dialogo).getByRole('combobox', { name: ROTULO_METODO })
  const opcaoSelecionada = (dialogo: HTMLElement) =>
    within(metodo(dialogo))
      .getAllByRole<HTMLOptionElement>('option')
      .find((opcao) => opcao.selected)?.textContent

  async function avancar(ms = ATRASO_PREVIA_MS) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }

  async function abrirEEscolher(user: Usuario, escopo: HTMLElement, botao: string, lista: string, item: string) {
    const gatilho = within(escopo).getByRole('button', { name: botao })
    if (gatilho.getAttribute('aria-expanded') !== 'true') await user.click(gatilho)
    await user.click(within(within(escopo).getByRole('listbox', { name: lista })).getByRole('option', { name: (n) => n.startsWith(item) }))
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

  /** Cadastro mensal por colaboradores (Fábio Nunes e Ana Souza), Cobertura de visitas (70) e Vendas por zona (50). */
  async function preencher(user: Usuario, dialogo: HTMLElement) {
    const d = within(dialogo)
    await colar(user, d.getByRole('textbox', { name: 'Nome do dashboard' }), 'PED Supervisores')
    await user.type(d.getByRole('textbox', { name: 'Pontuação base máxima' }), '120')
    await user.click(d.getByRole('button', { name: /^Tipo de vínculo do dashboard/ }))
    await user.click(
      within(d.getByRole('listbox', { name: 'Tipo de vínculo do dashboard' })).getByRole('option', {
        name: (n) => n.startsWith('Colaboradores específicos'),
      }),
    )
    await abrirEEscolher(user, dialogo, 'Selecionar colaborador', 'Colaboradores vinculados', 'Fábio Nunes')
    await abrirEEscolher(user, dialogo, 'Selecionar colaborador', 'Colaboradores vinculados', 'Ana Souza')
    const indicadores = d.getByRole('group', { name: 'Indicadores vinculados' })
    await abrirEEscolher(user, indicadores, 'Selecionar indicador', 'Indicadores', 'Cobertura de visitas')
    await abrirEEscolher(user, indicadores, 'Selecionar indicador', 'Indicadores', 'Vendas por zona')
    await user.type(d.getByRole('textbox', { name: 'Pontos base de Cobertura de visitas neste dashboard' }), '70')
    await user.type(d.getByRole('textbox', { name: 'Pontos base de Vendas por zona neste dashboard' }), '50')
    await user.selectOptions(d.getByRole('combobox', { name: 'Indicador base da faixa' }), 'Cobertura de visitas')
    await colar(user, d.getByRole('textbox', { name: 'Fórmula de pontuação' }), 'Pontos base × atingimento, sem limite.')
  }

  describe('listagem', () => {
    it('dashboard com método fora da lista (indisponível) não impede a aba de carregar', async () => {
      const lista = dashboardsApi().map((d) => ({ ...d, 'metodo de pontuacao': d.id === 1 ? METODO_REMOVIDO : 'padrao' }))
      simularSessao({ lista })
      renderizarApp('/dashboards')

      const tabela = await screen.findByRole('table', { name: 'Dashboards' })

      expect(within(tabela).getByText('PED Comercial')).toBeInTheDocument()
      expect(screen.queryByText('Resposta inválida do servidor.')).not.toBeInTheDocument()
    })
  })

  describe('cadastro', () => {
    it('"Método de pontuação" começa em "Padrão"; a prévia e o POST levam "metodo de pontuacao": "padrao"', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao()
      const dialogo = await abrirCadastro(user)

      expect(metodo(dialogo)).toHaveValue('padrao')
      expect(opcaoSelecionada(dialogo)).toBe('Padrão')

      await preencher(user, dialogo)
      await avancar()

      await waitFor(() => expect(posts(chamadas, `${ROTA}/previa-tarefa`)).toHaveLength(1))
      expect(corpoDaChamada(posts(chamadas, `${ROTA}/previa-tarefa`)[0])).toMatchObject({ 'metodo de pontuacao': 'padrao' })

      await user.click(within(dialogo).getByRole('button', { name: 'Salvar e criar tarefa no Bitrix' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(posts(chamadas, ROTA)).toHaveLength(1)
      expect(corpoDaChamada(posts(chamadas, ROTA)[0])).toMatchObject({ nome: 'PED Supervisores', 'metodo de pontuacao': 'padrao' })
    })

    it('400 "metodo de pontuacao invalido": a mensagem aparece no alerta do diálogo, que continua aberto', async () => {
      const user = usuarioRapido()
      simularSessao({ aoCriar: () => respostaErro(400, MENSAGEM_METODO_INVALIDO) })
      const dialogo = await abrirCadastro(user)

      await preencher(user, dialogo)
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar e criar tarefa no Bitrix' }))

      expect(await within(dialogo).findByRole('alert')).toHaveTextContent(MENSAGEM_METODO_INVALIDO)
      expect(screen.getByRole('dialog', { name: 'Novo dashboard' })).toBeInTheDocument()
      expect(within(dialogo).getByRole('textbox', { name: 'Nome do dashboard' })).toHaveValue('PED Supervisores')
    })
  })

  describe('edição', () => {
    it('detalhe com "padrao": o campo vem em "Padrão" e o PUT leva "metodo de pontuacao": "padrao"', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao({ metodoDoDetalhe: 'padrao' })
      const dialogo = await abrirEdicaoGerentes(user)

      expect(metodo(dialogo)).toHaveValue('padrao')
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

      expect(await screen.findByText('Dashboard atualizado.')).toBeInTheDocument()
      expect(puts(chamadas)).toHaveLength(1)
      expect(corpoDaChamada(puts(chamadas)[0])).toMatchObject({ 'metodo de pontuacao': 'padrao', 'enviar tarefa ti': false })
    })

    it.each<[string, string | null | undefined]>([
      ['null', null],
      ['ausente', undefined],
    ])('detalhe com o método %s: o campo vem em "Padrão" e o PUT leva "padrao"', async (_caso, metodoDoDetalhe) => {
      const user = usuarioRapido()
      const chamadas = simularSessao({ metodoDoDetalhe })
      const dialogo = await abrirEdicaoGerentes(user)

      expect(metodo(dialogo)).toHaveValue('padrao')
      expect(opcaoSelecionada(dialogo)).toBe('Padrão')
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

      expect(await screen.findByText('Dashboard atualizado.')).toBeInTheDocument()
      expect(corpoDaChamada(puts(chamadas)[0])).toMatchObject({ 'metodo de pontuacao': 'padrao' })
    })

    it('método indisponível: "{código} (indisponível)" selecionado; salvar mostra o erro e não faz o PUT; com "Padrão", o PUT leva "padrao"', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao({ metodoDoDetalhe: METODO_REMOVIDO })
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

    it('400 "metodo de pontuacao invalido" no PUT: a mensagem aparece no alerta do diálogo, que continua aberto', async () => {
      const user = usuarioRapido()
      simularSessao({ metodoDoDetalhe: 'padrao', aoEditar: () => respostaErro(400, MENSAGEM_METODO_INVALIDO) })
      const dialogo = await abrirEdicaoGerentes(user)

      await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

      expect(await within(dialogo).findByRole('alert')).toHaveTextContent(MENSAGEM_METODO_INVALIDO)
      expect(screen.getByRole('dialog', { name: 'Editar dashboard' })).toBeInTheDocument()
    })
  })
})
