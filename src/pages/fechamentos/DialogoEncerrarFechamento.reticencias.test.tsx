import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { definirToken, limparToken } from '../../services/sessao'
import { respostaJson, simularApi, type RotaFalsa } from '../../test/apiFalsa'
import { FECHAMENTO_COMERCIAL_API, previaComercialApi, respostaEncerramentoApi } from '../../test/fechamentosFalsos'
import { carregarFechamentoDominio, carregarPreviaDominio } from '../../test/previaFalsos'
import { usuarioRapido } from '../../test/usuario'
import { DialogoEncerrarFechamento } from './DialogoEncerrarFechamento'

const COMERCIAL = carregarFechamentoDominio(FECHAMENTO_COMERCIAL_API)
const ROTA_PREVIA = 'GET /api/ped/fechamentos/1/previa'
const ROTA_ENCERRAR = 'POST /api/ped/fechamentos/1/encerrar'

/**
 * F12.11 — reticências padronizadas (decisão do usuário de 02/12/2026: caractere único "…", U+2026).
 * No encerramento: "Calculando as imagens…" enquanto consulta a prévia e "Encerrando…" no botão enquanto grava.
 */
describe('F12.11 — DialogoEncerrarFechamento: reticências com "…"', () => {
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

  const dialogo = () => screen.getByRole('dialog', { name: 'Encerrar PED Comercial — 4º tri/2026' })

  function simular(rotas: Record<string, RotaFalsa>) {
    return simularApi(fetchFalso, {
      [ROTA_PREVIA]: () => respostaJson(previaComercialApi()),
      [ROTA_ENCERRAR]: () => respostaJson(respostaEncerramentoApi()),
      ...rotas,
    })
  }

  it('aberto sem prévia, mostra "Calculando as imagens…" enquanto consulta', () => {
    simular({ [ROTA_PREVIA]: () => new Promise<Response>(() => {}) })
    render(<DialogoEncerrarFechamento fechamento={COMERCIAL} onCancelar={vi.fn()} onEncerrado={vi.fn()} />)

    expect(within(dialogo()).getByText('Calculando as imagens…')).toBeInTheDocument()
  })

  it('enquanto grava, o botão mostra "Encerrando…" (desabilitado), sem três pontos', async () => {
    const user = usuarioRapido()
    const previa = await carregarPreviaDominio(fetchFalso, previaComercialApi(), 1)
    let liberar: (resposta: Response) => void = () => {}
    simular({ [ROTA_ENCERRAR]: () => new Promise<Response>((resolver) => (liberar = resolver)) })
    const onEncerrado = vi.fn()
    render(<DialogoEncerrarFechamento fechamento={COMERCIAL} previa={previa} onCancelar={vi.fn()} onEncerrado={onEncerrado} />)

    await user.click(within(dialogo()).getByRole('button', { name: 'Encerrar e gerar 2 imagens' }))

    const botao = await within(dialogo()).findByRole('button', { name: 'Encerrando…' })
    expect(botao).toBeDisabled()
    expect(within(dialogo()).queryByRole('button', { name: 'Encerrando...' })).not.toBeInTheDocument()

    liberar(respostaJson(respostaEncerramentoApi()))
    await waitFor(() => expect(onEncerrado).toHaveBeenCalledTimes(1))
  })
})
