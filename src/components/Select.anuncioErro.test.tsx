import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Select } from './Select'

/**
 * F12.8 (RNF-05; M10 da revisão de acessibilidade da F12.1) — `Select` com a prop opcional
 * `anunciarErro` (padrão `true`): com `false`, o erro continua visível, com `aria-invalid` e na
 * descrição acessível do select, mas sem `role="alert"` e fora de região live.
 */
const emRegiaoAnunciada = (elemento: HTMLElement) =>
  elemento.closest('[role="alert"], [role="status"], [role="log"], [aria-live]:not([aria-live="off"])') !== null

const OPCOES = [
  { valor: '1', rotulo: 'Comercial' },
  { valor: '2', rotulo: 'Financeiro' },
]

describe('F12.8 — Select: prop anunciarErro (RNF-05, M10)', () => {
  it('sem a prop, o erro continua anunciado como alerta', () => {
    render(<Select rotulo="Tipo" opcoes={OPCOES} placeholder="Selecione" erro="Selecione o tipo." />)

    expect(screen.getByRole('alert')).toHaveTextContent('Selecione o tipo.')
  })

  it('anunciarErro={false}: erro visível, select inválido e descrito pela mensagem, sem role="alert"', () => {
    render(<Select rotulo="Tipo" opcoes={OPCOES} placeholder="Selecione" erro="Selecione o tipo." anunciarErro={false} />)

    const select = screen.getByRole('combobox', { name: 'Tipo' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(emRegiaoAnunciada(screen.getByText('Selecione o tipo.'))).toBe(false)
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(select).toHaveAccessibleDescription('Selecione o tipo.')
  })
})
