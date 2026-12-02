import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { simularSessaoPreenchimento } from '../../test/preenchimentoTelaFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import { usuarioRapido } from '../../test/usuario'

/**
 * F12.10 (RNF-05, item de prioridade baixa da revisão de acessibilidade de 24/11/2026) — integração na aba
 * Preenchimento: os botões "Corrigir" e "Histórico" levam o nome do apontamento no nome acessível
 * ("Corrigir Inadimplência", "Histórico de Inadimplência" ou equivalente, começando pelo texto visível),
 * de modo que são distinguíveis fora da linha e abrem o diálogo do apontamento certo.
 * Relógio fixo em 13/11/2026 (só `Date`).
 */
describe('F12.10 — Preenchimento: "Corrigir" e "Histórico" com o nome do apontamento (integração)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 13, 12, 0, 0))
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  const aba = (tipo: string) =>
    within(screen.getByRole('tablist', { name: 'Tipos de apontamento' })).getByRole('tab', { name: (nome) => nome.startsWith(tipo) })

  async function abrirTelaNaAbaFinanceiro() {
    simularSessaoPreenchimento(fetchFalso, 'preenchedor')
    renderizarApp('/preenchimento')
    await screen.findByRole('article', { name: 'Visitas a clientes' })
    await usuarioRapido().click(aba('Financeiro'))
    await screen.findByRole('article', { name: 'Inadimplência' })
  }

  it('"Corrigir Inadimplência" (nome com o apontamento) abre "Corrigir lançamento" do apontamento', async () => {
    const user = usuarioRapido()
    await abrirTelaNaAbaFinanceiro()

    await user.click(screen.getByRole('button', { name: /^Corrigir\b.*Inadimplência/ }))

    const dialogo = screen.getByRole('dialog', { name: 'Corrigir lançamento' })
    expect(dialogo).toHaveTextContent('Inadimplência')
  })

  it('"Histórico" com o nome do apontamento abre "Histórico do apontamento"', async () => {
    const user = usuarioRapido()
    await abrirTelaNaAbaFinanceiro()

    await user.click(screen.getByRole('button', { name: /^Histórico\b.*Inadimplência/ }))

    expect(await screen.findByRole('dialog', { name: 'Histórico do apontamento' })).toBeInTheDocument()
  })
})
