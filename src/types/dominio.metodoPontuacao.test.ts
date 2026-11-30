import { describe, expect, it } from 'vitest'
import { METODOS_PONTUACAO, ROTULOS_METODO_PONTUACAO, type MetodoPontuacao } from './dominio'

/**
 * F7.16 — Método de pontuação do dashboard (A-08 do back-end, no ar desde 26/11/2026).
 *
 * Lista fechada dos métodos que o front oferece, registrada em código (como no back-end): hoje só `padrao`
 * ("Padrão"). Para acrescentar um método depois, basta incluir o código em `METODOS_PONTUACAO` e o rótulo
 * em `ROTULOS_METODO_PONTUACAO`.
 */
describe('F7.16 — Método de pontuação do dashboard: lista fixa de métodos (dominio.ts)', () => {
  it('METODOS_PONTUACAO tem hoje só o método "padrao"', () => {
    expect(METODOS_PONTUACAO).toEqual(['padrao'])
  })

  it('ROTULOS_METODO_PONTUACAO: "padrao" é exibido como "Padrão"', () => {
    expect(ROTULOS_METODO_PONTUACAO).toEqual({ padrao: 'Padrão' })
  })

  it('todo método da lista tem rótulo não vazio', () => {
    for (const metodo of METODOS_PONTUACAO) {
      const codigo: MetodoPontuacao = metodo
      expect(ROTULOS_METODO_PONTUACAO[codigo]).toEqual(expect.any(String))
      expect(ROTULOS_METODO_PONTUACAO[codigo].trim()).not.toBe('')
    }
  })
})
