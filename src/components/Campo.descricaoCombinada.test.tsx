import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Campo } from './Campo'

const idsDescricao = (elemento: HTMLElement) => (elemento.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)

/**
 * F12.10 (RNF-05, item de prioridade baixa da revisão de acessibilidade de 24/11/2026) — `Campo` com
 * `aria-describedby` informado por quem usa: antes, o atributo vindo das props substituía os ids do erro
 * e da dica (o espalhamento `{...resto}` vinha depois). Regra: o `aria-describedby` final combina os ids
 * informados com os do erro e da dica, sem perder nenhum.
 */
describe('F12.10 — Campo: aria-describedby combinado com erro e dica', () => {
  it('com erro e dica, mantém o id informado e acrescenta os do erro e da dica', () => {
    render(
      <>
        <p id="ajuda-externa">Use o nome do sistema de origem.</p>
        <Campo rotulo="Identificador" aria-describedby="ajuda-externa" erro="Informe o identificador." dica="Até 60 caracteres." />
      </>,
    )

    const campo = screen.getByRole('textbox', { name: 'Identificador' })
    const ids = idsDescricao(campo)
    expect(ids).toContain('ajuda-externa')
    expect(ids).toHaveLength(3)
    expect(campo).toHaveAccessibleDescription(expect.stringContaining('Use o nome do sistema de origem.'))
    expect(campo).toHaveAccessibleDescription(expect.stringContaining('Informe o identificador.'))
    expect(campo).toHaveAccessibleDescription(expect.stringContaining('Até 60 caracteres.'))
  })

  it('só com erro, combina o id informado com o do erro', () => {
    render(
      <>
        <p id="ajuda-externa">Use o nome do sistema de origem.</p>
        <Campo rotulo="Identificador" aria-describedby="ajuda-externa" erro="Informe o identificador." />
      </>,
    )

    const campo = screen.getByRole('textbox', { name: 'Identificador' })
    expect(idsDescricao(campo)).toHaveLength(2)
    expect(campo).toHaveAccessibleDescription(expect.stringContaining('Use o nome do sistema de origem.'))
    expect(campo).toHaveAccessibleDescription(expect.stringContaining('Informe o identificador.'))
  })

  it('aceita vários ids informados', () => {
    render(
      <>
        <p id="ajuda-a">Primeira ajuda.</p>
        <p id="ajuda-b">Segunda ajuda.</p>
        <Campo rotulo="Identificador" aria-describedby="ajuda-a ajuda-b" dica="Até 60 caracteres." />
      </>,
    )

    const campo = screen.getByRole('textbox', { name: 'Identificador' })
    const ids = idsDescricao(campo)
    expect(ids).toEqual(expect.arrayContaining(['ajuda-a', 'ajuda-b']))
    expect(ids).toHaveLength(3)
    expect(campo).toHaveAccessibleDescription(expect.stringContaining('Até 60 caracteres.'))
  })

  it('sem erro e sem dica, mantém só o id informado', () => {
    render(
      <>
        <p id="ajuda-externa">Use o nome do sistema de origem.</p>
        <Campo rotulo="Identificador" aria-describedby="ajuda-externa" />
      </>,
    )

    expect(screen.getByRole('textbox', { name: 'Identificador' })).toHaveAttribute('aria-describedby', 'ajuda-externa')
  })
})
