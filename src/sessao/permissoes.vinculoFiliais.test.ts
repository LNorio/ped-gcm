import { describe, expect, it } from 'vitest'
import type { Perfil } from '../types/dominio'
import { podeExecutar } from './permissoes'

const PERFIS: Perfil[] = ['admin', 'validador', 'preenchedor']

/**
 * F7.17 — Dashboards por filiais restritos ao administrador (D-5, Swagger de produção 2026-11-30d): o validador
 * edita normalmente um dashboard por `filiais`, mas **só o admin tira** esse dashboard do vínculo `filiais`
 * (o `PUT` do validador com outro `tipo de vinculo` devolve `403`). Trocar **para** `filiais` continua permitido
 * ao validador. Nova ação `'remover-vinculo-filiais'`: só Admin.
 */
describe('F7.17 — Permissão "remover-vinculo-filiais" (podeExecutar)', () => {
  it('só o Admin pode tirar um dashboard do vínculo Filiais', () => {
    expect(PERFIS.filter((perfil) => podeExecutar(perfil, 'remover-vinculo-filiais'))).toEqual(['admin'])
  })

  it('sem perfil (null) não pode', () => {
    expect(podeExecutar(null, 'remover-vinculo-filiais')).toBe(false)
  })

  it('editar dashboards continua com Admin e Validador', () => {
    expect(PERFIS.filter((perfil) => podeExecutar(perfil, 'editar-dashboard'))).toEqual(['admin', 'validador'])
  })
})
