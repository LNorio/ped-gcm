import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SeletorBusca, type SeletorBuscaProps } from './SeletorBusca'

/**
 * F12.11 — reticências padronizadas (decisão do usuário de 02/12/2026: caractere único "…", U+2026).
 * O placeholder padrão da busca do `SeletorBusca` passa de "{rotuloBusca}..." para "{rotuloBusca}…".
 */
describe('F12.11 — SeletorBusca: placeholder padrão com "…"', () => {
  function renderizar(extras: Partial<SeletorBuscaProps> = {}) {
    render(
      <SeletorBusca
        textoBotao="Selecionar indicador"
        aberto
        onAlternar={vi.fn()}
        rotuloBusca="Buscar indicador"
        busca=""
        onBusca={vi.fn()}
        rotuloLista="Indicadores"
        opcoes={[{ id: '1', nome: 'Cobertura de visitas' }]}
        mensagemVazia={null}
        onEscolher={vi.fn()}
        {...extras}
      />,
    )
  }

  const busca = () => screen.getByRole('searchbox', { name: 'Buscar indicador' })

  it('sem placeholderBusca, o placeholder é "{rotuloBusca}…" (U+2026), sem três pontos', () => {
    renderizar()

    expect(busca()).toHaveAttribute('placeholder', 'Buscar indicador…')
    expect(busca().getAttribute('placeholder')).not.toContain('...')
  })

  it('com placeholderBusca, usa o texto informado sem alterá-lo', () => {
    renderizar({ placeholderBusca: 'Buscar por nome, cargo ou filial…' })

    expect(busca()).toHaveAttribute('placeholder', 'Buscar por nome, cargo ou filial…')
  })
})
