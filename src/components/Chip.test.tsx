import { render, screen } from '@testing-library/react'
import { usuarioRapido } from '../test/usuario'
import { describe, expect, it, vi } from 'vitest'
import { Chip } from './Chip'

describe('F1.6 — Componentes base: Chip (filtro)', () => {
  it('é um botão type="button" com aria-pressed refletindo "ativo" (padrão inativo)', () => {
    const { rerender } = render(<Chip ativo>Ativos</Chip>)

    const chip = screen.getByRole('button', { name: /Ativos/ })
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(chip).toHaveAttribute('type', 'button')

    rerender(<Chip>Ativos</Chip>)
    expect(screen.getByRole('button', { name: /Ativos/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it.each([7, 0])('exibe a contagem %i junto ao rótulo', (contagem) => {
    render(<Chip contagem={contagem}>Com problemas</Chip>)

    const chip = screen.getByRole('button', { name: /Com problemas/ })
    expect(chip).toHaveTextContent('Com problemas')
    expect(chip).toHaveTextContent(String(contagem))
  })

  it('chama onClick ao ser clicado e pode ser desabilitado', async () => {
    const user = usuarioRapido()
    const onClick = vi.fn()
    const { rerender } = render(<Chip onClick={onClick}>Todas</Chip>)

    await user.click(screen.getByRole('button', { name: /Todas/ }))
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(<Chip disabled>Todas</Chip>)
    expect(screen.getByRole('button', { name: /Todas/ })).toBeDisabled()
  })
})
