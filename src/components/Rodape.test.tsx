import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Rodape } from './Rodape'

const TEXTO = 'Desenvolvido pelo Departamento de TI do Grupo Comercial Mariano'

describe('F1.5 — Rodapé institucional', () => {
  it.each([
    ['padrão', undefined],
    ['tom="claro" (telas de fundo azul)', 'claro' as const],
  ])('%s: é um único rodapé semântico (contentinfo) com o texto do Departamento de TI', (_caso, tom) => {
    render(<Rodape tom={tom} />)

    expect(screen.getAllByRole('contentinfo')).toHaveLength(1)
    expect(screen.getByRole('contentinfo')).toHaveTextContent(TEXTO)
  })
})
