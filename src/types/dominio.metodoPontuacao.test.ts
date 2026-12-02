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

/**
 * F7.16 (alterado em 30/11/2026): a lista oficial vem de `GET /api/ped/metodos-pontuacao`; a lista fixa acima vira
 * a **alternativa** usada quando a chamada falha (rede, 404 antes do deploy, resposta inválida).
 * `METODOS_PONTUACAO_ALTERNATIVOS: readonly OpcaoMetodoPontuacao[]` monta essa alternativa no mesmo formato da
 * API (`{ codigo, nome, disponivel: true }`), a partir de `METODOS_PONTUACAO` e `ROTULOS_METODO_PONTUACAO`.
 */
describe('F7.16 — Lista alternativa de métodos (METODOS_PONTUACAO_ALTERNATIVOS)', () => {
  it('tem o método "padrao" ("Padrão") disponível, no formato da API', async () => {
    const { METODOS_PONTUACAO_ALTERNATIVOS } = await import('./dominio')

    expect(METODOS_PONTUACAO_ALTERNATIVOS).toEqual([{ codigo: 'padrao', nome: 'Padrão', disponivel: true }])
  })

  it('acompanha a lista fixa: um item por código, com o rótulo de ROTULOS_METODO_PONTUACAO', async () => {
    const { METODOS_PONTUACAO_ALTERNATIVOS } = await import('./dominio')

    expect(METODOS_PONTUACAO_ALTERNATIVOS.map((metodo) => metodo.codigo)).toEqual([...METODOS_PONTUACAO])
    for (const metodo of METODOS_PONTUACAO_ALTERNATIVOS) {
      expect(metodo.nome).toBe(ROTULOS_METODO_PONTUACAO[metodo.codigo as MetodoPontuacao])
    }
  })
})
