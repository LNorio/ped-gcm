import { describe, expect, it } from 'vitest'
import { DASHBOARD_COMERCIAL_API, DASHBOARD_GERENTES_API } from '../test/dashboardsFalsos'
import { FECHAMENTO_COMERCIAL_API, FECHAMENTO_GERENTES_API } from '../test/fechamentosFalsos'
import type { DadosDashboard } from '../types/dominio'
import { paraCorpoDashboard, paraDashboard, paraFechamento } from './adaptadores'

const BASE: DadosDashboard = {
  nome: 'Resultado financeiro por filial',
  periodicidade: 'mensal',
  pontuacaoBaseMaxima: 100,
  tipoVinculo: 'filiais',
  itensVinculados: ['101'],
  indicadores: [{ idIndicador: 12, pontosBase: 100 }],
  indicadorBaseDaFaixa: 12,
  formulaDePontuacao: 'Soma simples.',
  observacaoParaTi: null,
  metodoDePontuacao: 'padrao',
}

/**
 * F7.17 — Dashboards por filiais restritos ao administrador (D-5, Swagger de produção 2026-11-30d).
 *
 * O campo booleano `"acesso restrito"` (aditivo) vem na lista e no detalhe de `/ped/dashboards` e na lista de
 * `/ped/fechamentos`. O front **só lê** o campo: não calcula a restrição pelo `"tipo de vinculo"`.
 * - `paraDashboard`: `Dashboard.acessoRestrito` (`boolean`); ausente ou `null` → `false` (compatibilidade).
 * - `paraFechamento`: `Fechamento.acessoRestrito` (`boolean`); ausente ou `null` → `false`.
 * - `paraCorpoDashboard`: o campo é calculado pelo back-end e **não** vai no corpo do POST/PUT.
 */
describe('F7.17 — adaptadores: "acesso restrito" do dashboard e do fechamento', () => {
  describe('paraDashboard', () => {
    it('"acesso restrito": true vira acessoRestrito true', () => {
      expect(paraDashboard({ ...DASHBOARD_COMERCIAL_API, 'acesso restrito': true }).acessoRestrito).toBe(true)
    })

    it('"acesso restrito": false vira acessoRestrito false', () => {
      expect(paraDashboard({ ...DASHBOARD_COMERCIAL_API, 'acesso restrito': false }).acessoRestrito).toBe(false)
    })

    it('sem a chave (resposta anterior a 30/11/2026) vira false, mesmo em dashboard por filiais', () => {
      expect(DASHBOARD_COMERCIAL_API['tipo de vinculo']).toBe('filiais')
      expect(paraDashboard(DASHBOARD_COMERCIAL_API)).toHaveProperty('acessoRestrito', false)
    })

    it('null vira false', () => {
      const comNulo = { ...DASHBOARD_GERENTES_API, 'acesso restrito': null } as unknown as typeof DASHBOARD_GERENTES_API
      expect(paraDashboard(comNulo).acessoRestrito).toBe(false)
    })

    it('o front não calcula a restrição pelo vínculo: dashboard por cargos com true é restrito; por filiais com false não é', () => {
      expect(paraDashboard({ ...DASHBOARD_GERENTES_API, 'acesso restrito': true }).acessoRestrito).toBe(true)
      expect(paraDashboard({ ...DASHBOARD_COMERCIAL_API, 'acesso restrito': false }).acessoRestrito).toBe(false)
    })
  })

  describe('paraFechamento', () => {
    it('"acesso restrito": true vira acessoRestrito true', () => {
      expect(paraFechamento({ ...FECHAMENTO_COMERCIAL_API, 'acesso restrito': true }).acessoRestrito).toBe(true)
    })

    it('"acesso restrito": false vira acessoRestrito false', () => {
      expect(paraFechamento({ ...FECHAMENTO_COMERCIAL_API, 'acesso restrito': false }).acessoRestrito).toBe(false)
    })

    it('sem a chave vira false, mesmo em fechamento de dashboard por filiais', () => {
      expect(paraFechamento(FECHAMENTO_COMERCIAL_API)).toHaveProperty('acessoRestrito', false)
      expect(paraFechamento(FECHAMENTO_GERENTES_API)).toHaveProperty('acessoRestrito', false)
    })
  })

  describe('paraCorpoDashboard', () => {
    it('não envia "acesso restrito" (o campo é calculado pelo back-end)', () => {
      expect(paraCorpoDashboard(BASE)).not.toHaveProperty('acesso restrito')
    })
  })
})
