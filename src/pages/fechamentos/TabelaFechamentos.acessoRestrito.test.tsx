import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraFechamento } from '../../services/adaptadores'
import { FECHAMENTO_COMERCIAL_API, FECHAMENTO_GERENTES_API, FECHAMENTO_VENDEDORES_API } from '../../test/fechamentosFalsos'
import type { Fechamento } from '../../types/dominio'
import { TabelaFechamentos } from './TabelaFechamentos'

const ETIQUETA = 'Restrito ao administrador'
const LEGENDA = 'Fechamentos por dashboard'

const FECHAMENTOS: Fechamento[] = [
  paraFechamento({ ...FECHAMENTO_GERENTES_API, 'acesso restrito': false }),
  paraFechamento({ ...FECHAMENTO_COMERCIAL_API, 'acesso restrito': true }),
  paraFechamento(FECHAMENTO_VENDEDORES_API),
]

const linha = (nome: string) => within(screen.getByRole('table', { name: LEGENDA })).getByText(nome).closest('tr')!

/**
 * F7.17 — Dashboards por filiais restritos ao administrador (D-5): na lista de fechamentos (que só traz linhas
 * restritas ao admin), a etiqueta "Restrito ao administrador" aparece quando `acessoRestrito` é `true`; sem
 * etiqueta quando `false` ou ausente.
 */
describe('F7.17 — TabelaFechamentos: etiqueta "Restrito ao administrador"', () => {
  function renderizar(fechamentos: Fechamento[] = FECHAMENTOS) {
    render(<TabelaFechamentos fechamentos={fechamentos} onPrevisualizar={vi.fn()} onEncerrar={vi.fn()} />)
  }

  it('fechamento com acessoRestrito true mostra a etiqueta na coluna Dashboard', () => {
    renderizar()

    expect(within(linha('PED Comercial')).getByText(ETIQUETA)).toBeInTheDocument()
  })

  it('acessoRestrito false ou ausente não mostra a etiqueta', () => {
    renderizar()

    expect(within(linha('PED Gerentes')).queryByText(ETIQUETA)).not.toBeInTheDocument()
    expect(within(linha('PED Vendedores')).queryByText(ETIQUETA)).not.toBeInTheDocument()
    expect(screen.getAllByText(ETIQUETA)).toHaveLength(1)
  })

  it('a etiqueta convive com as demais (unidade sem tabela de faixas)', () => {
    renderizar()

    expect(within(linha('PED Comercial')).getByText('Sem tabela de faixas: 1 unidade')).toBeInTheDocument()
    expect(within(linha('PED Comercial')).getByText(ETIQUETA)).toBeInTheDocument()
  })
})
