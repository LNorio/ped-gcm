import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { ProvedorSessaoFalso } from '../test/ProvedorSessaoFalso'
import { acessoFalso } from '../test/sessaoFalsa'
import type { Perfil } from '../types/dominio'
import { podeExecutar, type AcaoPermissao } from './permissoes'
import { usePermissoes } from './usePermissoes'

/** Matriz de ações (seção 2 do documento de requisitos; Validador com acesso total a Tipos). */
const MATRIZ: ReadonlyArray<[Perfil, AcaoPermissao, boolean]> = [
  ['admin', 'excluir-tipo', true],
  ['admin', 'alterar-situacao-apontamento', true],
  ['admin', 'excluir-apontamento', true],
  ['validador', 'excluir-tipo', true],
  ['validador', 'alterar-situacao-apontamento', true],
  ['validador', 'excluir-apontamento', false],
  ['preenchedor', 'excluir-tipo', false],
  ['preenchedor', 'alterar-situacao-apontamento', false],
  ['preenchedor', 'excluir-apontamento', false],
]

const ACOES: AcaoPermissao[] = ['excluir-tipo', 'alterar-situacao-apontamento', 'excluir-apontamento']
const PERFIS: Perfil[] = ['admin', 'validador', 'preenchedor']

function comPerfil(perfil: Perfil | null) {
  return ({ children }: { children: ReactNode }) => (
    <ProvedorSessaoFalso
      sessao={{
        estado: perfil === null ? 'sem-acesso' : 'autenticado',
        acesso: acessoFalso({ perfil, todasAsFiliais: perfil === 'admin' || perfil === 'validador' }),
      }}
    >
      {children}
    </ProvedorSessaoFalso>
  )
}

describe('F1.13 — Permissões de ação por perfil (podeExecutar)', () => {
  it.each(MATRIZ)('%s → %s: %s', (perfil, acao, esperado) => {
    expect(podeExecutar(perfil, acao)).toBe(esperado)
  })

  it('sem perfil (null) nunca pode executar nenhuma ação', () => {
    for (const acao of ACOES) expect(podeExecutar(null, acao)).toBe(false)
  })
})

describe('F1.13 — Permissões de ação por perfil (usePermissoes().podeAcao)', () => {
  it.each(PERFIS)('%s: podeAcao segue a matriz de ações', (perfil) => {
    const { result } = renderHook(() => usePermissoes(), { wrapper: comPerfil(perfil) })

    for (const [perfilDaLinha, acao, esperado] of MATRIZ) {
      if (perfilDaLinha === perfil) expect(result.current.podeAcao(acao), acao).toBe(esperado)
    }
  })

  it('sem perfil ou sem acesso carregado (sessão anônima): podeAcao sempre falso', () => {
    const semPerfil = renderHook(() => usePermissoes(), { wrapper: comPerfil(null) })
    for (const acao of ACOES) expect(semPerfil.result.current.podeAcao(acao)).toBe(false)

    const anonimo = renderHook(() => usePermissoes(), {
      wrapper: ({ children }) => (
        <ProvedorSessaoFalso sessao={{ estado: 'anonimo', acesso: null }}>{children}</ProvedorSessaoFalso>
      ),
    })
    for (const acao of ACOES) expect(anonimo.result.current.podeAcao(acao)).toBe(false)
  })

  it('continua expondo abas e pode(aba) da F2.6', () => {
    const { result } = renderHook(() => usePermissoes(), { wrapper: comPerfil('preenchedor') })

    expect(result.current.abas).toEqual(['inicio', 'apontamentos', 'dados-externos', 'preenchimento'])
    expect(result.current.pode('apontamentos')).toBe(true)
  })
})
