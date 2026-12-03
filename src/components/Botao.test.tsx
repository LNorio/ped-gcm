import { render, screen } from '@testing-library/react'
import { usuarioRapido } from '../test/usuario'
import { describe, expect, it, vi } from 'vitest'
import { Botao } from './Botao'

describe('F1.6 — Componentes base: Botao', () => {
  it('por padrão é type="button", variante "primario", sem tamanho pequeno e mantém classes extras', () => {
    render(<Botao className="minha-classe">Salvar</Botao>)

    const botao = screen.getByRole('button', { name: 'Salvar' })
    expect(botao).toHaveAttribute('type', 'button')
    expect(botao).toHaveClass('botao', 'botao--primario', 'minha-classe')
    expect(botao).not.toHaveClass('botao--pequeno')
  })

  it('aceita type="submit" e o tamanho pequeno', () => {
    render(
      <Botao type="submit" tamanho="pequeno">
        Enviar
      </Botao>,
    )

    const botao = screen.getByRole('button', { name: 'Enviar' })
    expect(botao).toHaveAttribute('type', 'submit')
    expect(botao).toHaveClass('botao--pequeno')
  })

  it('chama onClick ao ser clicado e não chama quando desabilitado', async () => {
    const user = usuarioRapido()
    const onClick = vi.fn()
    const { rerender } = render(<Botao onClick={onClick}>Salvar</Botao>)

    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(
      <Botao onClick={onClick} disabled>
        Salvar
      </Botao>,
    )
    const botao = screen.getByRole('button', { name: 'Salvar' })
    expect(botao).toBeDisabled()
    await user.click(botao)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it.each(['primario', 'dourado', 'contorno', 'perigo', 'perigo-cheio', 'link'] as const)(
    'aplica a classe da variante "%s"',
    (variante) => {
      render(<Botao variante={variante}>Ação</Botao>)

      expect(screen.getByRole('button', { name: 'Ação' })).toHaveClass(`botao--${variante}`)
    },
  )

  it('botão de ícone recebe nome acessível por aria-label', () => {
    render(
      <Botao aria-label="Fechar">
        <svg aria-hidden="true" />
      </Botao>,
    )

    expect(screen.getByRole('button', { name: 'Fechar' })).toBeInTheDocument()
  })
})
