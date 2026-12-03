import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { corpoDaChamada, respostaErro, respostaJson, simularApi, cabecalhoDaChamada } from '../test/apiFalsa'
import {
  DASHBOARD_COMERCIAL_API,
  DASHBOARD_GERENTES_API,
  dashboardsApi,
  detalheDashboardApi,
  previaTarefaApi,
  respostaGravacaoApi,
} from '../test/dashboardsFalsos'
import type { DadosDashboard, OpcaoMetodoPontuacao } from '../types/dominio'
import { ApiError, MENSAGEM_RESPOSTA_INVALIDA, MENSAGEM_SEM_CONEXAO } from './api'
import {
  atualizarDashboard,
  criarDashboard,
  listarDashboards,
  obterDashboard,
  obterPreviaTarefa,
  listarMetodosPontuacao,
} from './dashboardsService'
import { definirToken, limparToken } from './sessao'

const ROTA = '/api/ped/dashboards'
const MENSAGEM_METODO_INVALIDO = 'metodo de pontuacao invalido: use um destes: padrao'

/**
 * F7.16 — Método de pontuação do dashboard (A-08 do back-end, Swagger de produção de 26/11/2026,
 * `"metodo de pontuacao"`: texto, nullable, até 40 caracteres).
 *
 * - Listagem e detalhe: `"metodo de pontuacao"` vira `metodoDePontuacao` (`string | null`); ausente ou `null`
 *   → `null`; código fora da lista do front (método removido no back-end) é mantido, sem rejeitar a resposta;
 *   valor que não é texto (número, objeto, booleano) → `ApiError(200, "Resposta inválida do servidor.")`,
 *   como os demais campos fora do formato.
 * - POST, PUT e prévia da tarefa: `"metodo de pontuacao"` vai no corpo quando `metodoDePontuacao` é informado;
 *   sem ele, a chave é omitida (o back-end usa `padrao` no cadastro e mantém o atual na edição).
 * - O `400` "metodo de pontuacao invalido: use um destes: padrao" chega como `ApiError` com a mensagem do
 *   back-end, como os demais erros.
 */
const NOVO: DadosDashboard = {
  nome: 'PED Lojas',
  periodicidade: 'mensal',
  pontuacaoBaseMaxima: 100,
  tipoVinculo: 'filiais',
  itensVinculados: ['101'],
  indicadores: [{ idIndicador: 3, pontosBase: 100 }],
  indicadorBaseDaFaixa: 3,
  formulaDePontuacao: 'Soma simples.',
  observacaoParaTi: null,
  metodoDePontuacao: 'padrao',
}

describe('F7.16 — Serviço de dashboards: método de pontuação ("metodo de pontuacao")', () => {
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

  describe('listarDashboards — leitura de "metodo de pontuacao"', () => {
    it('"padrao" vira metodoDePontuacao "padrao" em cada item', async () => {
      const lista = dashboardsApi().map((dashboard) => ({ ...dashboard, 'metodo de pontuacao': 'padrao' }))
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(lista) })

      const dashboards = await listarDashboards()

      expect(dashboards.map((dashboard) => dashboard.metodoDePontuacao)).toEqual(lista.map(() => 'padrao'))
    })

    it('null e ausente viram null', async () => {
      const [comercial, gerentes] = dashboardsApi()
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([{ ...comercial, 'metodo de pontuacao': null }, gerentes]) })

      const dashboards = await listarDashboards()

      expect(dashboards.map((dashboard) => dashboard.metodoDePontuacao)).toEqual([null, null])
    })

    it('código fora da lista do front (método indisponível) é mantido e não derruba a listagem', async () => {
      const [comercial, gerentes] = dashboardsApi()
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson([{ ...comercial, 'metodo de pontuacao': 'regressiva_2025' }, { ...gerentes, 'metodo de pontuacao': 'padrao' }]),
      })

      const dashboards = await listarDashboards()

      expect(dashboards.map((dashboard) => [dashboard.nome, dashboard.metodoDePontuacao])).toEqual([
        ['PED Comercial', 'regressiva_2025'],
        ['PED Gerentes', 'padrao'],
      ])
    })

    it.each<[string, unknown]>([
      ['número', 1],
      ['objeto', { codigo: 'padrao' }],
      ['booleano', true],
    ])('valor que não é texto (%s) → "Resposta inválida do servidor."', async (_caso, valor) => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([{ ...DASHBOARD_COMERCIAL_API, 'metodo de pontuacao': valor }]) })

      const erro = await listarDashboards().catch((falha: unknown) => falha)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, message: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('obterDashboard — leitura de "metodo de pontuacao" no detalhe', () => {
    it('"padrao" vira metodoDePontuacao "padrao"', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/1`]: () => respostaJson({ ...detalheDashboardApi(DASHBOARD_COMERCIAL_API), 'metodo de pontuacao': 'padrao' }),
      })

      expect((await obterDashboard(1)).metodoDePontuacao).toBe('padrao')
    })

    it('null vira null', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/1`]: () => respostaJson({ ...detalheDashboardApi(DASHBOARD_COMERCIAL_API), 'metodo de pontuacao': null }),
      })

      expect((await obterDashboard(1)).metodoDePontuacao).toBeNull()
    })

    it('ausente vira null', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/2`]: () => respostaJson(detalheDashboardApi(DASHBOARD_GERENTES_API)) })

      expect(await obterDashboard(2)).toHaveProperty('metodoDePontuacao', null)
    })

    it('código fora da lista do front é mantido como veio (o formulário mostra como indisponível)', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/1`]: () => respostaJson({ ...detalheDashboardApi(DASHBOARD_COMERCIAL_API), 'metodo de pontuacao': 'regressiva_2025' }),
      })

      expect((await obterDashboard(1)).metodoDePontuacao).toBe('regressiva_2025')
    })

    it('valor que não é texto → "Resposta inválida do servidor."', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/1`]: () => respostaJson({ ...detalheDashboardApi(DASHBOARD_COMERCIAL_API), 'metodo de pontuacao': 7 }),
      })

      await expect(obterDashboard(1)).rejects.toMatchObject({ status: 200, message: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('gravação: "metodo de pontuacao" no corpo', () => {
    it('criarDashboard (POST) envia "metodo de pontuacao"', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson(respostaGravacaoApi(DASHBOARD_COMERCIAL_API), 201),
      })

      await criarDashboard(NOVO)

      expect(corpoDaChamada(chamadas[0])).toMatchObject({ 'metodo de pontuacao': 'padrao' })
    })

    it('atualizarDashboard (PUT) envia "metodo de pontuacao" junto de "enviar tarefa ti"', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`PUT ${ROTA}/1`]: () => respostaJson(respostaGravacaoApi(DASHBOARD_COMERCIAL_API)),
      })

      await atualizarDashboard(1, { ...NOVO, enviarTarefaTi: false })

      expect(corpoDaChamada(chamadas[0])).toMatchObject({ 'metodo de pontuacao': 'padrao', 'enviar tarefa ti': false })
    })

    it('obterPreviaTarefa (POST previa-tarefa) envia "metodo de pontuacao"', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`POST ${ROTA}/previa-tarefa`]: () => respostaJson(previaTarefaApi('PED Lojas')),
      })

      await obterPreviaTarefa(NOVO)

      expect(corpoDaChamada(chamadas[0])).toMatchObject({ 'metodo de pontuacao': 'padrao' })
    })

    it('sem metodoDePontuacao, a chave é omitida (o back-end decide: padrao no cadastro, mantém na edição)', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson(respostaGravacaoApi(DASHBOARD_COMERCIAL_API), 201),
        [`PUT ${ROTA}/1`]: () => respostaJson(respostaGravacaoApi(DASHBOARD_COMERCIAL_API)),
      })
      const semMetodo: DadosDashboard = { ...NOVO }
      delete semMetodo.metodoDePontuacao

      await criarDashboard(semMetodo)
      await atualizarDashboard(1, semMetodo)

      expect(corpoDaChamada(chamadas[0])).not.toHaveProperty('metodo de pontuacao')
      expect(corpoDaChamada(chamadas[1])).not.toHaveProperty('metodo de pontuacao')
    })

    it('400 "metodo de pontuacao invalido" chega como ApiError com a mensagem do back-end', async () => {
      simularApi(fetchFalso, { [`POST ${ROTA}`]: () => respostaErro(400, MENSAGEM_METODO_INVALIDO) })

      await expect(criarDashboard(NOVO)).rejects.toMatchObject({ status: 400, message: MENSAGEM_METODO_INVALIDO })
    })
  })
})

const ROTA_METODOS = '/api/ped/metodos-pontuacao'

/** Resposta real (Swagger de produção 2026-11-30d): lista pura `[{ codigo, nome, disponivel }]`. */
const RESPOSTA_REAL = [{ codigo: 'padrao', nome: 'Padrão', disponivel: true }]

/**
 * F7.16 (alterado em 30/11/2026) — `listarMetodosPontuacao()`: `GET /api/ped/metodos-pontuacao` (admin e
 * validador). O back-end pede para não fixar a lista no front.
 *
 * - Resposta: lista pura de `{ codigo: string, nome: string, disponivel: boolean }`, devolvida na ordem da API
 *   como `OpcaoMetodoPontuacao[]` (inclusive itens com `disponivel: false`; quem filtra é o formulário).
 * - Fora do formato (não é lista, item sem `codigo`/`nome` em texto ou sem `disponivel` booleano) →
 *   `ApiError(200, "Resposta inválida do servidor.")`; um item inválido rejeita a resposta inteira.
 * - Erros HTTP e de rede chegam como `ApiError` (a página usa a lista alternativa nesses casos).
 */
describe('F7.16 — listarMetodosPontuacao (GET /api/ped/metodos-pontuacao)', () => {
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

  it('faz GET com o token e devolve a lista do formato real', async () => {
    const chamadas = simularApi(fetchFalso, { [`GET ${ROTA_METODOS}`]: () => respostaJson(RESPOSTA_REAL) })

    await expect(listarMetodosPontuacao()).resolves.toEqual<OpcaoMetodoPontuacao[]>([{ codigo: 'padrao', nome: 'Padrão', disponivel: true }])

    expect(chamadas).toHaveLength(1)
    expect(chamadas[0].metodo).toBe('GET')
    expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
  })

  it('mantém a ordem da API e os itens indisponíveis', async () => {
    simularApi(fetchFalso, {
      [`GET ${ROTA_METODOS}`]: () =>
        respostaJson([
          { codigo: 'ponderado', nome: 'Ponderado', disponivel: true },
          { codigo: 'padrao', nome: 'Padrão', disponivel: true },
          { codigo: 'antigo', nome: 'Antigo', disponivel: false },
        ]),
    })

    await expect(listarMetodosPontuacao()).resolves.toEqual([
      { codigo: 'ponderado', nome: 'Ponderado', disponivel: true },
      { codigo: 'padrao', nome: 'Padrão', disponivel: true },
      { codigo: 'antigo', nome: 'Antigo', disponivel: false },
    ])
  })

  it('lista vazia é aceita', async () => {
    simularApi(fetchFalso, { [`GET ${ROTA_METODOS}`]: () => respostaJson([]) })

    await expect(listarMetodosPontuacao()).resolves.toEqual([])
  })

  it.each<[string, unknown]>([
    ['objeto em vez de lista', { codigo: 'padrao', nome: 'Padrão', disponivel: true }],
    ['texto', 'padrao'],
    ['item sem codigo', [{ nome: 'Padrão', disponivel: true }]],
    ['codigo numérico', [{ codigo: 1, nome: 'Padrão', disponivel: true }]],
    ['item sem nome', [{ codigo: 'padrao', disponivel: true }]],
    ['disponivel ausente', [{ codigo: 'padrao', nome: 'Padrão' }]],
    ['disponivel em texto', [{ codigo: 'padrao', nome: 'Padrão', disponivel: 'sim' }]],
    ['um item inválido entre válidos', [...RESPOSTA_REAL, null]],
  ])('resposta fora do formato (%s) → "Resposta inválida do servidor."', async (_caso, corpo) => {
    simularApi(fetchFalso, { [`GET ${ROTA_METODOS}`]: () => respostaJson(corpo) })

    const erro = await listarMetodosPontuacao().catch((falha: unknown) => falha)

    expect(erro).toBeInstanceOf(ApiError)
    expect(erro).toMatchObject({ status: 200, message: MENSAGEM_RESPOSTA_INVALIDA })
  })

  it('404 (rota ainda não publicada) e 403 propagam ApiError', async () => {
    simularApi(fetchFalso, { [`GET ${ROTA_METODOS}`]: () => respostaErro(404, 'recurso nao encontrado') })
    await expect(listarMetodosPontuacao()).rejects.toMatchObject({ status: 404 })

    vi.restoreAllMocks()
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    simularApi(fetchFalso, { [`GET ${ROTA_METODOS}`]: () => respostaErro(403, 'perfil sem permissao para esta acao no PED') })
    await expect(listarMetodosPontuacao()).rejects.toMatchObject({ status: 403 })
  })

  it('falha de rede propaga ApiError de conexão', async () => {
    fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(listarMetodosPontuacao()).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
  })
})
