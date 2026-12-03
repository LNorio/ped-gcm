import { describe, expect, it } from 'vitest'
import { paraTabelaFaixas } from '../../services/adaptadores'
import {
  TABELA_COMERCIAL_100_INATIVA_API,
  TABELA_GERAL_GERENTES_INATIVA_API,
  TABELA_GERAL_SUPERVISORES_API,
} from '../../test/faixasFalsos'
import { nomeTabelaFaixas, textoConflitoFaixas, textoFilialTabelaFaixas } from './regrasFaixas'
import { type ConflitoFaixas } from '../../services/faixasService'

describe('F8.7 — nome e filial exibidos da faixa geral (regrasFaixas)', () => {
  it('nomeTabelaFaixas da faixa geral é "{dashboard} · Geral"', () => {
    expect(nomeTabelaFaixas(paraTabelaFaixas(TABELA_GERAL_SUPERVISORES_API))).toBe('PED Supervisores · Geral')
    expect(nomeTabelaFaixas(paraTabelaFaixas(TABELA_GERAL_GERENTES_INATIVA_API))).toBe('PED Gerentes · Geral')
  })

  it('nomeTabelaFaixas da faixa por filial continua "{dashboard} · Filial {código}", também inativa', () => {
    expect(nomeTabelaFaixas(paraTabelaFaixas(TABELA_COMERCIAL_100_INATIVA_API))).toBe('PED Comercial · Filial 100')
  })

  it('textoFilialTabelaFaixas: "Todas as filiais (geral)" na faixa geral e "{código} - {nome}" na faixa por filial', () => {
    expect(textoFilialTabelaFaixas(paraTabelaFaixas(TABELA_GERAL_SUPERVISORES_API))).toBe('Todas as filiais (geral)')
    expect(textoFilialTabelaFaixas(paraTabelaFaixas(TABELA_COMERCIAL_100_INATIVA_API))).toBe('100 - MATRIZ')
  })
})

/**
 * F8.12* — `400` de conflito no cadastro e na reativação (contrato final): cada item de `conflitos`
 * é `{ id, geral, filial, "nome filial" }` (no domínio, `ConflitoFaixas`). A tela mostra cada tabela
 * em conflito como "Geral (todas as filiais)" ou "Filial {código} – {nome}" (travessão “–”).
 */
describe('F8.7 — textoConflitoFaixas (tabelas em conflito do 400)', () => {
  it.each<[string, ConflitoFaixas, string]>([
    ['faixa geral', { id: 7, geral: true, filial: null, nomeFilial: null }, 'Geral (todas as filiais)'],
    ['faixa por filial', { id: 3, geral: false, filial: '100', nomeFilial: 'MATRIZ' }, 'Filial 100 – MATRIZ'],
    ['faixa por filial sem o nome', { id: 3, geral: false, filial: '100', nomeFilial: null }, 'Filial 100'],
    ['filial null sem "geral" (tratada como geral)', { id: 9, geral: false, filial: null, nomeFilial: null }, 'Geral (todas as filiais)'],
  ])('%s', (_caso, conflito, texto) => {
    expect(textoConflitoFaixas(conflito)).toBe(texto)
  })
})
