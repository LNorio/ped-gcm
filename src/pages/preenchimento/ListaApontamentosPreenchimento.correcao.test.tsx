import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { APONTAMENTO_INADIMPLENCIA, APONTAMENTO_VISITAS, telaMesFechado, tiposPreenchimento } from '../../test/preenchimentoTelaFalsos'
import { usuarioRapido } from '../../test/usuario'
import { ListaApontamentosPreenchimento, type ListaApontamentosPreenchimentoProps } from './ListaApontamentosPreenchimento'

/**
 * Ações de correção e histórico na linha do apontamento (F9.7 — RF-62, RF-68, RF-69):
 * - "Corrigir" só no mês editável e só em apontamento já lançado (com valor);
 * - "Histórico" em apontamento já lançado, em qualquer mês (consulta incluída);
 * - apontamento sem valor não tem nenhum dos dois.
 * Os botões chamam `onCorrigir(apontamento)` e `onVerHistorico(apontamento)`.
 */
describe('F9.7 — ListaApontamentosPreenchimento ("Corrigir" e "Histórico" por apontamento)', () => {
  function renderizar(props: Partial<ListaApontamentosPreenchimentoProps> = {}) {
    const completas: ListaApontamentosPreenchimentoProps = {
      tipos: tiposPreenchimento(),
      editavel: true,
      rascunhos: {},
      onAlterarRascunho: vi.fn(),
      erros: {},
      onCorrigir: vi.fn(),
      onVerHistorico: vi.fn(),
      ...props,
    }
    render(<ListaApontamentosPreenchimento {...completas} />)
    return completas
  }

  const linha = (nome: string) => screen.getByRole('article', { name: nome })
  // Subabas por tipo (alteração de 13/11/2026): "Inadimplência" fica na aba Financeiro.
  const aba = (tipo: string) =>
    within(screen.getByRole('tablist', { name: 'Tipos de apontamento' })).getByRole('tab', { name: (nome) => nome.startsWith(tipo) })

  it('mês editável: apontamentos já lançados oferecem "Corrigir" e "Histórico"', async () => {
    const user = usuarioRapido()
    renderizar()

    expect(within(linha('Visitas a clientes')).getByRole('button', { name: /^Corrigir\b/ })).toBeInTheDocument()
    expect(within(linha('Visitas a clientes')).getByRole('button', { name: /^Histórico\b/ })).toBeInTheDocument()
    await user.click(aba('Financeiro'))
    expect(within(linha('Inadimplência')).getByRole('button', { name: /^Corrigir\b/ })).toBeInTheDocument()
    expect(within(linha('Inadimplência')).getByRole('button', { name: /^Histórico\b/ })).toBeInTheDocument()
  })

  it('apontamento sem valor não oferece "Corrigir" nem "Histórico"', () => {
    renderizar()

    expect(within(linha('Vitrine montada')).queryByRole('button', { name: /^Corrigir\b/ })).not.toBeInTheDocument()
    expect(within(linha('Vitrine montada')).queryByRole('button', { name: /^Histórico\b/ })).not.toBeInTheDocument()
  })

  it('"Corrigir" chama onCorrigir com o apontamento da linha', async () => {
    const user = usuarioRapido()
    const props = renderizar()
    await user.click(aba('Financeiro'))

    await user.click(within(linha('Inadimplência')).getByRole('button', { name: /^Corrigir\b/ }))

    expect(props.onCorrigir).toHaveBeenCalledWith(APONTAMENTO_INADIMPLENCIA)
    expect(props.onVerHistorico).not.toHaveBeenCalled()
  })

  it('"Histórico" chama onVerHistorico com o apontamento da linha', async () => {
    const user = usuarioRapido()
    const props = renderizar()

    await user.click(within(linha('Visitas a clientes')).getByRole('button', { name: /^Histórico\b/ }))

    expect(props.onVerHistorico).toHaveBeenCalledWith(APONTAMENTO_VISITAS)
    expect(props.onCorrigir).not.toHaveBeenCalled()
  })

  it('mês não editável (consulta): nenhum "Corrigir", mas "Histórico" continua nos já lançados', async () => {
    const user = usuarioRapido()
    renderizar({ tipos: telaMesFechado().tipos, editavel: false })

    expect(screen.queryByRole('button', { name: /^Corrigir\b/ })).not.toBeInTheDocument()
    expect(within(linha('Visitas a clientes')).getByRole('button', { name: /^Histórico\b/ })).toBeInTheDocument()
    expect(within(linha('Vitrine montada')).queryByRole('button', { name: /^Histórico\b/ })).not.toBeInTheDocument()
    await user.click(aba('Financeiro'))
    expect(screen.queryByRole('button', { name: /^Corrigir\b/ })).not.toBeInTheDocument()
    expect(within(linha('Inadimplência')).getByRole('button', { name: /^Histórico\b/ })).toBeInTheDocument()
  })
})
