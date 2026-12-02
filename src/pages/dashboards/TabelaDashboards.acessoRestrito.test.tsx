import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraDashboard } from '../../services/adaptadores'
import { DASHBOARD_COMERCIAL_API, DASHBOARD_GERENTES_API, DASHBOARD_LOGISTICA_API } from '../../test/dashboardsFalsos'
import type { Dashboard } from '../../types/dominio'
import { TabelaDashboards } from './TabelaDashboards'

const ETIQUETA = 'Restrito ao administrador'

/** PED Comercial (filiais, restrito), PED Gerentes (cargos, não restrito) e PED Logística (filiais, sem o campo). */
const DASHBOARDS: Dashboard[] = [
  paraDashboard({ ...DASHBOARD_COMERCIAL_API, 'acesso restrito': true }),
  paraDashboard({ ...DASHBOARD_GERENTES_API, 'acesso restrito': false }),
  paraDashboard(DASHBOARD_LOGISTICA_API),
]

function renderizar(dashboards: Dashboard[] = DASHBOARDS) {
  render(
    <TabelaDashboards
      dashboards={dashboards}
      podeEditar={false}
      podeAlterarSituacao={false}
      podeConcluir={false}
      podeExcluir={false}
      onEditar={vi.fn()}
      onVerHistorico={vi.fn()}
      onPreencher={vi.fn()}
      onAlterarSituacao={vi.fn()}
      onConcluir={vi.fn()}
      onExcluir={vi.fn()}
    />,
  )
}

const linha = (nome: string) => within(screen.getByRole('table', { name: 'Dashboards' })).getByText(nome).closest('tr')!

/**
 * F7.17 — Dashboards por filiais restritos ao administrador (D-5): na lista de dashboards, a etiqueta
 * "Restrito ao administrador" aparece na linha quando `acessoRestrito` é `true` (lido de `"acesso restrito"`).
 * Sem etiqueta quando `false`. O front não calcula a restrição pelo vínculo.
 */
describe('F7.17 — TabelaDashboards: etiqueta "Restrito ao administrador"', () => {
  it('dashboard com acessoRestrito true mostra a etiqueta na linha', () => {
    renderizar()

    expect(within(linha('PED Comercial')).getByText(ETIQUETA)).toBeInTheDocument()
  })

  it('acessoRestrito false não mostra a etiqueta', () => {
    renderizar()

    expect(within(linha('PED Gerentes')).queryByText(ETIQUETA)).not.toBeInTheDocument()
  })

  it('dashboard por filiais sem o campo (false) não mostra a etiqueta: o front não deduz pelo vínculo', () => {
    renderizar()

    expect(within(linha('PED Logística')).getByText('Por filial')).toBeInTheDocument()
    expect(within(linha('PED Logística')).queryByText(ETIQUETA)).not.toBeInTheDocument()
  })

  it('a etiqueta aparece uma única vez na tabela', () => {
    renderizar()

    expect(screen.getAllByText(ETIQUETA)).toHaveLength(1)
  })
})
