import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paraTabelaFaixas } from '../../services/adaptadores'
import { definirToken, limparToken } from '../../services/sessao'
import { respostaJson, simularApi } from '../../test/apiFalsa'
import { TABELA_COMERCIAL_101_API, historicoFaixasApi, versaoFaixasApi } from '../../test/faixasFalsos'
import { usuarioRapido } from '../../test/usuario'
import { DialogoHistoricoFaixas } from './DialogoHistoricoFaixas'

const COMERCIAL_101 = paraTabelaFaixas(TABELA_COMERCIAL_101_API)
const ROTA = '/api/ped/faixas/1'

/**
 * F12.11 — reticências padronizadas (decisão do usuário de 02/12/2026: caractere único "…", U+2026).
 * Histórico de faixas: "Carregando histórico…" ao abrir e "Carregando faixas da versão v{N}…" ao ver uma versão.
 */
describe('F12.11 — DialogoHistoricoFaixas: reticências com "…"', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  const dialogo = () => screen.getByRole('dialog', { name: 'Histórico de versões' })

  it('ao abrir, anuncia "Carregando histórico…"', () => {
    simularApi(fetchFalso, { [`GET ${ROTA}/historico`]: () => new Promise<Response>(() => {}) })
    render(<DialogoHistoricoFaixas tabela={COMERCIAL_101} onFechar={vi.fn()} />)

    expect(within(dialogo()).getByRole('status')).toHaveTextContent('Carregando histórico…')
  })

  it('"Ver faixas da versão v1" anuncia "Carregando faixas da versão v1…" enquanto consulta a versão', async () => {
    const user = usuarioRapido()
    let liberar: (resposta: Response) => void = () => {}
    simularApi(fetchFalso, {
      [`GET ${ROTA}/historico`]: () => respostaJson(historicoFaixasApi()),
      [`GET ${ROTA}/versoes/1`]: () => new Promise<Response>((resolver) => (liberar = resolver)),
    })
    render(<DialogoHistoricoFaixas tabela={COMERCIAL_101} onFechar={vi.fn()} />)
    await waitFor(() => expect(within(dialogo()).getByRole('table', { name: 'Versões' })).toBeInTheDocument())

    await user.click(within(dialogo()).getByRole('button', { name: 'Ver faixas da versão v1' }))

    expect(await within(dialogo()).findByText('Carregando faixas da versão v1…')).toBeInTheDocument()

    liberar(respostaJson(versaoFaixasApi(1)))
    expect(await within(dialogo()).findByRole('table', { name: 'Faixas da versão v1' })).toBeInTheDocument()
  })
})
