import { describe, expect, it } from 'vitest'
import { DASHBOARD_COMERCIAL_API, DASHBOARD_GERENTES_API } from '../test/dashboardsFalsos'
import type { DadosDashboard } from '../types/dominio'
import { paraCorpoDashboard, paraDashboard } from './adaptadores'

/**
 * F7.16 — Método de pontuação do dashboard (A-08 do back-end, Swagger de produção de 26/11/2026):
 * - leitura: `"metodo de pontuacao"` (texto ou `null`, até 40 caracteres) vira `Dashboard.metodoDePontuacao`
 *   (`string | null`); ausente vira `null`. Um código fora da lista do front (método removido no back-end) é
 *   mantido como veio, para o formulário mostrá-lo como indisponível;
 * - gravação: `DadosDashboard.metodoDePontuacao?: MetodoPontuacao` vira `"metodo de pontuacao"` no corpo de
 *   POST/PUT `/api/ped/dashboards` e de `POST .../previa-tarefa`; sem o valor (ausente), a chave é omitida
 *   (o back-end usa `padrao` no cadastro e mantém o atual na edição).
 */
const BASE: DadosDashboard = {
  nome: 'PED Comercial',
  periodicidade: 'mensal',
  pontuacaoBaseMaxima: 100,
  tipoVinculo: 'filiais',
  itensVinculados: ['101'],
  indicadores: [{ idIndicador: 12, pontosBase: 100 }],
  indicadorBaseDaFaixa: 12,
  formulaDePontuacao: 'Soma simples.',
  observacaoParaTi: null,
}

describe('F7.16 — adaptadores: "metodo de pontuacao" do dashboard', () => {
  describe('paraDashboard (leitura da listagem e do detalhe)', () => {
    it('"metodo de pontuacao": "padrao" vira metodoDePontuacao "padrao"', () => {
      expect(paraDashboard({ ...DASHBOARD_COMERCIAL_API, 'metodo de pontuacao': 'padrao' }).metodoDePontuacao).toBe('padrao')
    })

    it('"metodo de pontuacao": null vira metodoDePontuacao null', () => {
      expect(paraDashboard({ ...DASHBOARD_COMERCIAL_API, 'metodo de pontuacao': null }).metodoDePontuacao).toBeNull()
    })

    it('sem a chave "metodo de pontuacao" (resposta anterior a 26/11/2026), metodoDePontuacao é null', () => {
      const dashboard = paraDashboard(DASHBOARD_GERENTES_API)

      expect(dashboard).toHaveProperty('metodoDePontuacao', null)
    })

    it('código fora da lista do front (método removido) é mantido como veio', () => {
      expect(paraDashboard({ ...DASHBOARD_COMERCIAL_API, 'metodo de pontuacao': 'regressiva_2025' }).metodoDePontuacao).toBe(
        'regressiva_2025',
      )
    })
  })

  describe('paraCorpoDashboard (POST, PUT e prévia da tarefa)', () => {
    it('com metodoDePontuacao "padrao", o corpo leva "metodo de pontuacao": "padrao"', () => {
      expect(paraCorpoDashboard({ ...BASE, metodoDePontuacao: 'padrao' })).toMatchObject({ 'metodo de pontuacao': 'padrao' })
    })

    it('o restante do corpo não muda com o método', () => {
      expect(paraCorpoDashboard({ ...BASE, metodoDePontuacao: 'padrao' })).toEqual({
        nome: 'PED Comercial',
        periodicidade: 'mensal',
        'pontuacao base maxima': 100,
        'tipo de vinculo': 'filiais',
        'itens vinculados': ['101'],
        indicadores: [{ 'id indicador': 12, 'pontos base': 100 }],
        'indicador base da faixa': 12,
        'formula de pontuacao': 'Soma simples.',
        'observacao para ti': null,
        'metodo de pontuacao': 'padrao',
      })
    })

    it('na edição, vai junto de "enviar tarefa ti"', () => {
      expect(paraCorpoDashboard({ ...BASE, metodoDePontuacao: 'padrao', enviarTarefaTi: true })).toMatchObject({
        'metodo de pontuacao': 'padrao',
        'enviar tarefa ti': true,
      })
    })

    it('sem metodoDePontuacao, a chave "metodo de pontuacao" é omitida', () => {
      expect(paraCorpoDashboard(BASE)).not.toHaveProperty('metodo de pontuacao')
    })
  })
})
