import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Select } from './Select'

const OPCOES = [
  { valor: 'porcentagem', rotulo: 'Porcentagem' },
  { valor: 'numeral', rotulo: 'Numeral' },
]

const idsDescricao = (elemento: HTMLElement) => (elemento.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)

/**
 * F12.10 (RNF-05, item de prioridade baixa da revisão de acessibilidade de 24/11/2026) — `Select` com
 * `aria-describedby` informado por quem usa: antes, o atributo vindo das props substituía os ids do erro
 * e da descrição. Regra: o `aria-describedby` final combina os ids informados com os do erro e da
 * `descricao`, sem perder nenhum.
 */
describe('F12.10 — Select: aria-describedby combinado com erro e descrição', () => {
  it('com erro e descrição, mantém o id informado e acrescenta os do erro e da descrição', () => {
    render(
      <>
        <p id="ajuda-externa">Define como o valor é lançado.</p>
        <Select
          rotulo="Tipo de valor"
          opcoes={OPCOES}
          defaultValue="numeral"
          aria-describedby="ajuda-externa"
          erro="Escolha o tipo de valor."
          descricao="Não pode ser alterado depois."
        />
      </>,
    )

    const select = screen.getByRole('combobox', { name: 'Tipo de valor' })
    const ids = idsDescricao(select)
    expect(ids).toContain('ajuda-externa')
    expect(ids).toHaveLength(3)
    expect(select).toHaveAccessibleDescription(expect.stringContaining('Define como o valor é lançado.'))
    expect(select).toHaveAccessibleDescription(expect.stringContaining('Escolha o tipo de valor.'))
    expect(select).toHaveAccessibleDescription(expect.stringContaining('Não pode ser alterado depois.'))
  })

  it('só com descrição, combina o id informado com o da descrição', () => {
    render(
      <>
        <p id="ajuda-externa">Define como o valor é lançado.</p>
        <Select rotulo="Tipo de valor" opcoes={OPCOES} defaultValue="numeral" aria-describedby="ajuda-externa" descricao="Não pode ser alterado depois." />
      </>,
    )

    const select = screen.getByRole('combobox', { name: 'Tipo de valor' })
    expect(idsDescricao(select)).toHaveLength(2)
    expect(select).toHaveAccessibleDescription(expect.stringContaining('Define como o valor é lançado.'))
    expect(select).toHaveAccessibleDescription(expect.stringContaining('Não pode ser alterado depois.'))
  })

  it('sem erro e sem descrição, mantém só o id informado', () => {
    render(
      <>
        <p id="ajuda-externa">Define como o valor é lançado.</p>
        <Select rotulo="Tipo de valor" opcoes={OPCOES} defaultValue="numeral" aria-describedby="ajuda-externa" />
      </>,
    )

    expect(screen.getByRole('combobox', { name: 'Tipo de valor' })).toHaveAttribute('aria-describedby', 'ajuda-externa')
  })
})
