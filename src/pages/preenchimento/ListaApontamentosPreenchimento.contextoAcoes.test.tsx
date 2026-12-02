import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { APONTAMENTO_INADIMPLENCIA, APONTAMENTO_VISITAS, tiposPreenchimento } from '../../test/preenchimentoTelaFalsos'
import { usuarioRapido } from '../../test/usuario'
import { ListaApontamentosPreenchimento, type ListaApontamentosPreenchimentoProps } from './ListaApontamentosPreenchimento'

/**
 * F12.10 (RNF-05, item de prioridade baixa da revisão de acessibilidade de 24/11/2026) — contexto nos botões
 * "Corrigir" e "Histórico" de cada apontamento: fora da linha (ex.: na lista de botões do leitor de tela),
 * vários "Corrigir" iguais não diziam a qual apontamento se referiam.
 *
 * Regra: o nome acessível de cada botão começa pelo texto visível ("Corrigir" ou "Histórico", critério
 * "rótulo no nome") e contém o nome do apontamento da linha (ex.: "Corrigir Visitas a clientes",
 * "Histórico de Visitas a clientes"). O texto visível continua "Corrigir" e "Histórico".
 */
describe('F12.10 — ListaApontamentosPreenchimento: contexto nos botões "Corrigir" e "Histórico"', () => {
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
  const aba = (tipo: string) =>
    within(screen.getByRole('tablist', { name: 'Tipos de apontamento' })).getByRole('tab', { name: (nome) => nome.startsWith(tipo) })

  it('"Corrigir" tem nome acessível que começa por "Corrigir" e contém o nome do apontamento', () => {
    renderizar()

    const botao = within(linha('Visitas a clientes')).getByRole('button', { name: /^Corrigir\b/ })
    expect(botao).toHaveAccessibleName(/^Corrigir\b.*Visitas a clientes/)
    expect(botao).toHaveTextContent(/^Corrigir$/)
  })

  it('"Histórico" tem nome acessível que começa por "Histórico" e contém o nome do apontamento', () => {
    renderizar()

    const botao = within(linha('Visitas a clientes')).getByRole('button', { name: /^Histórico\b/ })
    expect(botao).toHaveAccessibleName(/^Histórico\b.*Visitas a clientes/)
    expect(botao).toHaveTextContent(/^Histórico$/)
  })

  it('fora da linha, cada botão é encontrado pelo nome do apontamento', async () => {
    const user = usuarioRapido()
    const props = renderizar()

    await user.click(screen.getByRole('button', { name: /^Corrigir\b.*Visitas a clientes/ }))
    expect(props.onCorrigir).toHaveBeenCalledWith(APONTAMENTO_VISITAS)

    await user.click(aba('Financeiro'))
    await user.click(screen.getByRole('button', { name: /^Histórico\b.*Inadimplência/ }))
    expect(props.onVerHistorico).toHaveBeenCalledWith(APONTAMENTO_INADIMPLENCIA)
  })

  it('mês fechado: "Histórico" continua com o nome do apontamento', () => {
    renderizar({ editavel: false })

    expect(within(linha('Visitas a clientes')).getByRole('button', { name: /^Histórico\b/ })).toHaveAccessibleName(
      /^Histórico\b.*Visitas a clientes/,
    )
  })

  it('na busca (lista única de todos os tipos), os botões também levam o nome do apontamento', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.type(screen.getByLabelText('Buscar apontamento ou indicador'), 'Inadimpl')

    expect(within(linha('Inadimplência')).getByRole('button', { name: /^Corrigir\b/ })).toHaveAccessibleName(/^Corrigir\b.*Inadimplência/)
  })
})
