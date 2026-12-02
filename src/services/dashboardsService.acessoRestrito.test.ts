import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { corpoDaChamada, respostaErro, respostaJson, simularApi } from '../test/apiFalsa'
import { DASHBOARD_COMERCIAL_API, DASHBOARD_GERENTES_API, dashboardsApi, detalheDashboardApi } from '../test/dashboardsFalsos'
import type { DadosDashboard } from '../types/dominio'
import { ApiError, MENSAGEM_RESPOSTA_INVALIDA } from './api'
import { atualizarDashboard, listarDashboards, obterDashboard } from './dashboardsService'
import { definirToken, limparToken } from './sessao'

const ROTA = '/api/ped/dashboards'

/** Edição de um dashboard por filiais trocando para cargos (o validador recebe 403). */
const PARA_CARGOS: DadosDashboard = {
  nome: 'PED Comercial',
  periodicidade: 'trimestral',
  pontuacaoBaseMaxima: 100,
  tipoVinculo: 'cargos',
  itensVinculados: ['Vendedor'],
  indicadores: [{ idIndicador: 1, pontosBase: 100 }],
  indicadorBaseDaFaixa: 1,
  formulaDePontuacao: 'Soma simples.',
  observacaoParaTi: null,
  metodoDePontuacao: 'padrao',
}

/**
 * F7.17 — Serviço de dashboards: `"acesso restrito"` (D-5, Swagger de produção 2026-11-30d).
 *
 * - Listagem e detalhe: `"acesso restrito"` (booleano, aditivo, para todos os perfis) vira `acessoRestrito`;
 *   ausente ou `null` → `false`; outro tipo (texto, número, objeto) → `ApiError(200, "Resposta inválida do
 *   servidor.")`, como os demais campos validados.
 * - O campo não é enviado no POST/PUT (é calculado pelo back-end).
 * - `PUT` do validador tirando o dashboard do vínculo `filiais`: `403` "acesso restrito ao administrador",
 *   propagado como `ApiError(403, "Acesso restrito ao administrador")` (tradução central de `api.ts`).
 */
describe('F7.17 — Serviço de dashboards: "acesso restrito"', () => {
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

  describe('listarDashboards', () => {
    it('true e false viram acessoRestrito em cada item', async () => {
      const [comercial, gerentes] = dashboardsApi()
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson([{ ...comercial, 'acesso restrito': true }, { ...gerentes, 'acesso restrito': false }]),
      })

      const dashboards = await listarDashboards()

      expect(dashboards.map((d) => [d.nome, d.acessoRestrito])).toEqual([
        ['PED Comercial', true],
        ['PED Gerentes', false],
      ])
    })

    it('ausente e null viram false', async () => {
      const [comercial, gerentes] = dashboardsApi()
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([comercial, { ...gerentes, 'acesso restrito': null }]) })

      const dashboards = await listarDashboards()

      expect(dashboards.map((d) => d.acessoRestrito)).toEqual([false, false])
    })

    it.each<[string, unknown]>([
      ['texto', 'sim'],
      ['número', 1],
      ['objeto', { valor: true }],
    ])('valor que não é booleano (%s) → "Resposta inválida do servidor."', async (_caso, valor) => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([{ ...DASHBOARD_COMERCIAL_API, 'acesso restrito': valor }]) })

      const erro = await listarDashboards().catch((falha: unknown) => falha)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, message: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('obterDashboard', () => {
    it('true vira acessoRestrito true no detalhe', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/1`]: () => respostaJson({ ...detalheDashboardApi(DASHBOARD_COMERCIAL_API), 'acesso restrito': true }),
      })

      expect((await obterDashboard(1)).acessoRestrito).toBe(true)
    })

    it('ausente vira false', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/2`]: () => respostaJson(detalheDashboardApi(DASHBOARD_GERENTES_API)) })

      expect(await obterDashboard(2)).toHaveProperty('acessoRestrito', false)
    })

    it('valor que não é booleano → "Resposta inválida do servidor."', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/1`]: () => respostaJson({ ...detalheDashboardApi(DASHBOARD_COMERCIAL_API), 'acesso restrito': 'true' }),
      })

      await expect(obterDashboard(1)).rejects.toMatchObject({ status: 200, message: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('atualizarDashboard', () => {
    it('não envia "acesso restrito" no corpo', async () => {
      const chamadas = simularApi(fetchFalso, { [`PUT ${ROTA}/1`]: () => respostaJson({ mensagem: 'ok' }) })

      await atualizarDashboard(1, PARA_CARGOS)

      expect(corpoDaChamada(chamadas[0])).not.toHaveProperty('acesso restrito')
    })

    it('403 "acesso restrito ao administrador" (validador tirando do vínculo Filiais) → ApiError(403, "Acesso restrito ao administrador")', async () => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/1`]: () => respostaErro(403, 'acesso restrito ao administrador') })

      const erro = await atualizarDashboard(1, PARA_CARGOS).catch((falha: unknown) => falha)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 403, mensagem: 'Acesso restrito ao administrador' })
    })
  })
})
