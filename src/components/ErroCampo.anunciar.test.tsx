import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ErroCampo } from './ErroCampo'

/**
 * F12.8 (RNF-05; M10 e M11 da revisão de acessibilidade da F12.1) — `ErroCampo` com a prop opcional
 * `anunciar` (padrão `true`):
 * - `anunciar` omitido ou `true`: continua como hoje, `role="alert"` (F1.6);
 * - `anunciar={false}`: a mensagem continua visível e com o `id` (para o `aria-describedby` do campo),
 *   mas sem `role="alert"` e fora de qualquer região live — é lida junto com o campo quando ele recebe
 *   o foco, sem ser anunciada sozinha.
 */
const emRegiaoAnunciada = (elemento: HTMLElement) =>
  elemento.closest('[role="alert"], [role="status"], [role="log"], [aria-live]:not([aria-live="off"])') !== null

describe('F12.8 — ErroCampo: prop anunciar (RNF-05, M10/M11)', () => {
  it('sem a prop, a mensagem continua anunciada como alerta', () => {
    render(<ErroCampo id="erro-nome" mensagem="Informe o nome." />)

    expect(screen.getByRole('alert')).toHaveTextContent('Informe o nome.')
  })

  it('anunciar={true} mantém o role="alert"', () => {
    render(<ErroCampo id="erro-nome" mensagem="Informe o nome." anunciar />)

    expect(screen.getByRole('alert')).toHaveTextContent('Informe o nome.')
  })

  it('anunciar={false}: mensagem visível, com o id e a classe, sem role="alert" e fora de região live', () => {
    render(<ErroCampo id="erro-nome" mensagem="Informe o nome." anunciar={false} />)

    const mensagem = screen.getByText('Informe o nome.')
    expect(mensagem).toHaveAttribute('id', 'erro-nome')
    expect(mensagem).toHaveClass('erro-campo')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(emRegiaoAnunciada(mensagem)).toBe(false)
  })

  it('anunciar={false} sem mensagem continua sem renderizar nada', () => {
    const { container } = render(<ErroCampo mensagem={null} anunciar={false} />)

    expect(container).toBeEmptyDOMElement()
  })
})
