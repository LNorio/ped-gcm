import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraApontamento, paraDadoExterno } from '../../services/adaptadores'
import { APONTAMENTO_ROTEIRO_API } from '../../test/apontamentosFalsos'
import { DADO_FATURAMENTO_API } from '../../test/dadosExternosFalsos'
import { usuarioRapido } from '../../test/usuario'
import type { Apontamento, DadoExterno, NovoIndicador } from '../../types/dominio'
import { FormularioIndicador } from './FormularioIndicador'

const APONTAMENTOS: Apontamento[] = [APONTAMENTO_ROTEIRO_API].map(paraApontamento)
const DADOS_EXTERNOS: DadoExterno[] = [DADO_FATURAMENTO_API].map(paraDadoExterno)

/**
 * F12.11 — reticências padronizadas (decisão do usuário de 02/12/2026: caractere único "…", U+2026).
 * Buscas da composição do indicador: "Buscar apontamento…" e "Buscar dado externo…"; carga das listas:
 * "Carregando apontamentos e dados externos…".
 */
describe('F12.11 — FormularioIndicador: reticências com "…"', () => {
  function renderizar(carregandoComponentes = false) {
    render(
      <FormularioIndicador
        apontamentos={APONTAMENTOS}
        dadosExternos={DADOS_EXTERNOS}
        carregandoComponentes={carregandoComponentes}
        erroComponentes={null}
        salvando={false}
        erro={null}
        onSalvar={vi.fn<(dados: NovoIndicador) => void>()}
        onCancelar={vi.fn()}
      />,
    )
  }

  const grupoApontamentos = () => screen.getByRole('group', { name: 'Apontamentos' })
  const grupoDadoExterno = () => screen.getByRole('group', { name: 'Dado externo' })

  it('a busca de apontamentos tem o placeholder "Buscar apontamento…"', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(within(grupoApontamentos()).getByRole('button', { name: 'Selecionar apontamento' }))

    expect(within(grupoApontamentos()).getByRole('searchbox', { name: 'Buscar apontamento' })).toHaveAttribute(
      'placeholder',
      'Buscar apontamento…',
    )
  })

  it('a busca de dados externos tem o placeholder "Buscar dado externo…"', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(within(grupoDadoExterno()).getByRole('button', { name: 'Selecionar dado externo' }))

    expect(within(grupoDadoExterno()).getByRole('searchbox', { name: 'Buscar dado externo' })).toHaveAttribute(
      'placeholder',
      'Buscar dado externo…',
    )
  })

  it('enquanto carrega, anuncia "Carregando apontamentos e dados externos…"', () => {
    renderizar(true)

    expect(screen.getByRole('status')).toHaveTextContent('Carregando apontamentos e dados externos…')
    expect(screen.getByRole('status').textContent).not.toContain('...')
  })
})
