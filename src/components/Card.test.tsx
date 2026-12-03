import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Card } from './Card'

function corpoDoCard() {
  const corpo = screen.getByText('Conteúdo').closest('.card__corpo')
  if (!corpo) throw new Error('Corpo do card (.card__corpo) não encontrado')
  return corpo
}

describe('F1.6 — Componentes base: Card', () => {
  it('com título, é uma região nomeada por ele, com cabeçalho, ações e conteúdo', () => {
    render(
      <Card titulo="Apontamentos" acoes={<button type="button">Novo apontamento</button>}>
        <p>Lista</p>
      </Card>,
    )

    const regiao = screen.getByRole('region', { name: 'Apontamentos' })
    expect(within(regiao).getByRole('heading', { name: 'Apontamentos' })).toBeInTheDocument()
    expect(within(regiao).getByRole('button', { name: 'Novo apontamento' })).toBeInTheDocument()
    expect(within(regiao).getByText('Lista')).toBeInTheDocument()
  })

  it('sem título, renderiza o conteúdo sem cabeçalho', () => {
    render(
      <Card>
        <p>Conteúdo do card</p>
      </Card>,
    )

    expect(screen.getByText('Conteúdo do card')).toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })
})

describe('F1.12 — Card: prop semPadding', () => {
  it.each([
    ['sem a prop', undefined],
    ['semPadding={false}', false],
  ])('%s: o corpo não recebe a classe card__corpo--sem-padding', (_caso, semPadding) => {
    render(
      <Card semPadding={semPadding}>
        <p>Conteúdo</p>
      </Card>,
    )

    expect(corpoDoCard()).toHaveClass('card__corpo')
    expect(corpoDoCard()).not.toHaveClass('card__corpo--sem-padding')
  })

  it('com semPadding, o corpo recebe card__corpo--sem-padding mantendo card__corpo, sem afetar título, ações, região nem vazar como atributo', () => {
    render(
      <Card semPadding titulo="Tipos" className="minha-classe" acoes={<button type="button">Novo</button>}>
        <p>Conteúdo</p>
      </Card>,
    )

    expect(corpoDoCard()).toHaveClass('card__corpo', 'card__corpo--sem-padding')
    expect(screen.getByRole('region', { name: 'Tipos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tipos' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Novo' })).toBeInTheDocument()
    const card = corpoDoCard().closest('.card')
    expect(card).toHaveClass('minha-classe')
    expect(card).not.toHaveAttribute('sempadding')
    expect(card).not.toHaveAttribute('semPadding')
  })
})
