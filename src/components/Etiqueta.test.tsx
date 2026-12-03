import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Etiqueta } from './Etiqueta'

describe('F1.6 — Componentes base: Etiqueta (tag)', () => {
  it('exibe o texto informado no tom "neutro" por padrão e não é um botão (somente informativa)', () => {
    render(<Etiqueta>Vinculado a dashboard</Etiqueta>)

    expect(screen.getByText('Vinculado a dashboard')).toHaveClass('etiqueta', 'etiqueta--neutro')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it.each(['neutro', 'info', 'sucesso', 'alerta', 'perigo', 'dourado'] as const)('aplica o tom "%s"', (tom) => {
    render(<Etiqueta tom={tom}>Texto</Etiqueta>)

    expect(screen.getByText('Texto')).toHaveClass(`etiqueta--${tom}`)
  })
})
