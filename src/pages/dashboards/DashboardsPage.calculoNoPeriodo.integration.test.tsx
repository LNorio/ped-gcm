import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, corpoDaChamada, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import { respostaDadosExternosApi } from '../../test/dadosExternosFalsos'
import {
  DASHBOARD_COMERCIAL_API,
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
const AVISO =
  'Como o dashboard não é mensal, o sistema vai usar o resultado mensal de cada mês do período e fazer o cálculo escolhido em cada indicador.'
const ERRO_CALCULO = 'Selecione o cálculo no período.'

/**
 * F7.15 — contrato proposto em `docs/propostas-backend/PROPOSTA-calculo-no-periodo-dashboard.md`:
 * `"calculo do periodo"` em cada item de `indicadores` do POST/PUT (e da prévia) quando a periodicidade
 * não é mensal; o detalhe traz o mesmo campo para a edição vir preenchida.
 *
 * O cadastro semestral com "calculo do periodo" na prévia e no POST está no fluxo completo de
 * `DashboardsPage.cadastro.integration.test.tsx`; a validação, a omissão no mensal e a prévia só com todos
 * os cálculos, em `FormularioDashboard.calculoNoPeriodo.test.tsx`; a omissão no corpo do mensal, em
 * `adaptadores.calculoNoPeriodo.test.ts` e `dashboardsService.calculoNoPeriodo.test.ts`.
 */
describe('F7.15 — Cálculo no período dos indicadores em dashboard não mensal (integração: /dashboards, edição)', () => {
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

  function simularSessao(aoDetalhar?: () => Response) {
    const acesso = acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      [`GET ${ROTA}`]: rotaListarDashboards(() => dashboardsApi().filter((d) => d.id !== 3)),
      [`GET ${ROTA}/1`]: aoDetalhar ?? (() => respostaJson(detalheDashboardApi(DASHBOARD_COMERCIAL_API))),
      [`GET ${ROTA}/1/tarefas`]: () => respostaJson([]),
      'GET /api/ped/indicadores-cadastro': () => respostaJson(respostaIndicadoresApi(indicadoresParaDashboardApi())),
      'GET /api/ped/dados-externos-cadastro': () => respostaJson(respostaDadosExternosApi(dadosExternosParaDashboardApi())),
      'GET /api/ped/vinculos': rotaVinculos(),
      [`PUT ${ROTA}/1`]: () => respostaJson(respostaGravacaoApi(DASHBOARD_COMERCIAL_API, null)),
    })
  }

  const puts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'PUT')

  async function abrirEdicaoComercial(user: Usuario) {
    renderizarApp('/dashboards')
    await screen.findByRole('table', { name: 'Dashboards' })
    await escolherAcao(user, rotuloAcoesDashboard('PED Comercial'), 'Editar')
    const dialogo = screen.getByRole('dialog', { name: 'Editar dashboard' })
    await waitFor(() => expect(within(dialogo).getByRole('textbox', { name: 'Nome do dashboard' })).toHaveValue('PED Comercial'))
    await waitFor(() => expect(within(dialogo).queryByText('Carregando dados do formulário…')).not.toBeInTheDocument())
    return dialogo
  }

  const calculo = (dialogo: HTMLElement, nome: string) =>
    within(within(dialogo).getByRole('group', { name: 'Indicadores vinculados' })).getByRole('combobox', { name: `Cálculo no período de ${nome}` })

  it('PED Comercial (trimestral): os selects vêm preenchidos pelo "calculo do periodo" do detalhe e o PUT os devolve', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao()
    const dialogo = await abrirEdicaoComercial(user)

    await waitFor(() => expect(calculo(dialogo, 'Cobertura de visitas')).toHaveValue('media'))
    expect(calculo(dialogo, 'Faturamento líquido mensal')).toHaveValue('soma')
    expect(within(dialogo).getByText(AVISO)).toBeInTheDocument()

    await user.selectOptions(calculo(dialogo, 'Faturamento líquido mensal'), 'Usar só o último valor')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText('Dashboard atualizado.')).toBeInTheDocument()
    expect(puts(chamadas)).toHaveLength(1)
    expect(corpoDaChamada(puts(chamadas)[0])).toMatchObject({
      periodicidade: 'trimestral',
      indicadores: [
        { 'id indicador': 1, 'pontos base': 40, 'calculo do periodo': 'media' },
        { 'id indicador': 3, 'pontos base': 60, 'calculo do periodo': 'ultimo' },
      ],
    })
  })

  it('detalhe sem "calculo do periodo" (dashboard não mensal antigo): selects vazios; salvar exige o cálculo e não faz o PUT', async () => {
    const user = usuarioRapido()
    const detalhe = detalheDashboardApi(DASHBOARD_COMERCIAL_API)
    const chamadas = simularSessao(() =>
      respostaJson({ ...detalhe, indicadores: detalhe.indicadores.map((item) => ({ ...item, 'calculo do periodo': null })) }),
    )
    const dialogo = await abrirEdicaoComercial(user)

    await waitFor(() => expect(calculo(dialogo, 'Cobertura de visitas')).toHaveValue(''))
    expect(calculo(dialogo, 'Faturamento líquido mensal')).toHaveValue('')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    expect(within(dialogo).getAllByText(ERRO_CALCULO)).toHaveLength(2)
    expect(puts(chamadas)).toHaveLength(0)

    await user.selectOptions(calculo(dialogo, 'Cobertura de visitas'), 'Somar')
    await user.selectOptions(calculo(dialogo, 'Faturamento líquido mensal'), 'Somar')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText('Dashboard atualizado.')).toBeInTheDocument()
    expect(corpoDaChamada(puts(chamadas)[0])).toMatchObject({
      indicadores: [
        { 'id indicador': 1, 'pontos base': 40, 'calculo do periodo': 'soma' },
        { 'id indicador': 3, 'pontos base': 60, 'calculo do periodo': 'soma' },
      ],
    })
  })

  it('detalhe com "calculo do periodo" fora do enum: o diálogo mostra o erro de resposta inválida, sem o formulário', async () => {
    const user = usuarioRapido()
    const detalhe = detalheDashboardApi(DASHBOARD_COMERCIAL_API)
    simularSessao(() => respostaJson({ ...detalhe, indicadores: detalhe.indicadores.map((item) => ({ ...item, 'calculo do periodo': 'quinzenal' })) }))
    renderizarApp('/dashboards')
    await screen.findByRole('table', { name: 'Dashboards' })

    await escolherAcao(user, rotuloAcoesDashboard('PED Comercial'), 'Editar')

    const dialogo = screen.getByRole('dialog', { name: 'Editar dashboard' })
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Resposta inválida do servidor.')
    expect(within(dialogo).queryByRole('textbox', { name: 'Nome do dashboard' })).not.toBeInTheDocument()
  })
})
