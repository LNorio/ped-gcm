import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { definirToken, limparToken, obterExpiraEm, obterToken } from '../services/sessao'
import {
  respostaJson,
  respostaPendente,
  rotaEmSequencia,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../test/apiFalsa'
import { TEMPO_LIMITE_RENOVACAO_MS, iniciarRenovacaoSessao } from './renovacaoSessao'

/** `BroadcastChannel` falso: entrega às outras instâncias com o mesmo nome, numa microtarefa (ver sessaoEntreAbas.test.ts). */
class CanalFalso extends EventTarget {
  static abertos = new Set<CanalFalso>()
  readonly name: string
  onmessage: ((evento: MessageEvent) => void) | null = null

  constructor(nome: string) {
    super()
    this.name = nome
    CanalFalso.abertos.add(this)
  }

  postMessage(dados: unknown): void {
    const copia = structuredClone(dados)
    for (const outro of CanalFalso.abertos) {
      if (outro !== this && outro.name === this.name) queueMicrotask(() => outro.entregar(copia))
    }
  }

  entregar(dados: unknown): void {
    if (!CanalFalso.abertos.has(this)) return
    const evento = new MessageEvent('message', { data: dados })
    this.onmessage?.(evento)
    this.dispatchEvent(evento)
  }

  close(): void {
    CanalFalso.abertos.delete(this)
  }
}

function outraAba() {
  const canal = new CanalFalso('ped-sessao')
  const recebidas: unknown[] = []
  canal.onmessage = (evento) => recebidas.push(evento.data)
  return { recebidas }
}

const SEGUNDO = 1000
const MINUTO = 60 * SEGUNDO
const HORA = 60 * MINUTO
const AGORA = new Date(2026, 10, 30, 8, 0, 0)

function expiraEmDaqui(ms: number): string {
  return new Date(AGORA.getTime() + ms).toISOString()
}

function renovadoApi(token: string, expiraEm: string) {
  return { renovado: true, nome: 'Fulano de Tal', role: 'gerente', token, 'expira em': expiraEm, mensagem: 'token renovado' }
}

function renovacoes(chamadas: ChamadaRegistrada[]): ChamadaRegistrada[] {
  return chamadas.filter((chamada) => chamada.metodo === 'POST' && chamada.caminho === '/api/renovar-token')
}

async function avancar(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

async function processar(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
  await vi.advanceTimersByTimeAsync(0)
}

async function interagir(): Promise<void> {
  fireEvent.keyDown(document.body, { key: 'a' })
  await processar()
}

/**
 * F2.16 (cobertura complementar, revisão de qualidade de 30/11/2026) — tempo limite de `POST /renovar-token`.
 *
 * - `TEMPO_LIMITE_RENOVACAO_MS` = 60 s: sem resposta nesse prazo, a renovação é tratada como falha de rede; o
 *   indicador "renovação em andamento" é liberado e uma nova tentativa só acontece numa próxima interação, depois
 *   de pelo menos 30 s.
 * - A requisição abandonada não é cancelada: se responder depois com `renovado: true`, o token é trocado (se ainda
 *   não mudou) e publicado às outras abas.
 */
describe('F2.16 — Renovação da sessão: tempo limite de POST /renovar-token', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>
  const paradas: Array<() => void> = []
  const aoAtingirLimite = vi.fn<(expiraEm: string) => void>()

  beforeEach(() => {
    vi.useFakeTimers({ now: AGORA })
    CanalFalso.abertos.clear()
    vi.stubGlobal('BroadcastChannel', CanalFalso)
    sessionStorage.clear()
    limparToken()
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    aoAtingirLimite.mockReset()
  })

  afterEach(async () => {
    for (const parar of paradas.splice(0)) parar()
    // Libera o indicador de renovação em andamento do módulo, caso alguma chamada tenha ficado pendente.
    await vi.advanceTimersByTimeAsync(TEMPO_LIMITE_RENOVACAO_MS + SEGUNDO)
    CanalFalso.abertos.clear()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function iniciar(rotas: Record<string, RotaFalsa>, expiraEm: string = expiraEmDaqui(1 * HORA)): ChamadaRegistrada[] {
    definirToken('1|inicial', expiraEm)
    const chamadas = simularApi(fetchFalso, rotas)
    paradas.push(iniciarRenovacaoSessao({ aoAtingirLimite }))
    return chamadas
  }

  it('o tempo limite é de 60 segundos', () => {
    expect(TEMPO_LIMITE_RENOVACAO_MS).toBe(60 * SEGUNDO)
  })

  it('antes do tempo limite, nova interação não dispara outra chamada (renovação em andamento)', async () => {
    const primeira = respostaPendente()
    const chamadas = iniciar({ 'POST /api/renovar-token': primeira.rota })

    await interagir()
    expect(renovacoes(chamadas)).toHaveLength(1)

    await avancar(59 * SEGUNDO)
    await interagir()

    expect(renovacoes(chamadas)).toHaveLength(1)
  })

  it('sem resposta em 60 s: libera a renovação, espera ao menos 30 s e tenta de novo na próxima interação', async () => {
    const primeira = respostaPendente()
    const segunda = respostaPendente()
    const chamadas = iniciar({ 'POST /api/renovar-token': rotaEmSequencia(primeira.rota, segunda.rota) })

    await interagir()
    expect(renovacoes(chamadas)).toHaveLength(1)

    // Estoura o tempo limite: tratado como falha de rede (sem aviso de limite e sem mudar o token).
    await avancar(61 * SEGUNDO)
    expect(aoAtingirLimite).not.toHaveBeenCalled()
    expect(obterToken()).toBe('1|inicial')

    // Logo depois do tempo limite (menos de 30 s), a interação não tenta de novo.
    await interagir()
    expect(renovacoes(chamadas)).toHaveLength(1)

    // Sem interação, nada acontece mesmo depois do intervalo mínimo.
    await avancar(31 * SEGUNDO)
    expect(renovacoes(chamadas)).toHaveLength(1)

    // Passados mais de 30 s, a próxima interação tenta de novo.
    await interagir()
    expect(renovacoes(chamadas)).toHaveLength(2)
  })

  it('resposta tardia (depois do tempo limite) com renovado: true ainda troca o token e publica às outras abas', async () => {
    const aba = outraAba()
    const primeira = respostaPendente()
    const segunda = respostaPendente()
    const novoExpira = expiraEmDaqui(13 * HORA)
    const chamadas = iniciar({ 'POST /api/renovar-token': rotaEmSequencia(primeira.rota, segunda.rota) })

    await interagir()
    await avancar(61 * SEGUNDO)
    await avancar(31 * SEGUNDO)
    await interagir()
    expect(renovacoes(chamadas)).toHaveLength(2)

    primeira.responder(respostaJson(renovadoApi('2|tardio', novoExpira)))
    await processar()

    expect(obterToken()).toBe('2|tardio')
    expect(obterExpiraEm()).toBe(novoExpira)
    expect(aba.recebidas).toEqual([{ tipo: 'token-renovado', token: '2|tardio', expiraEm: novoExpira }])
    expect(aoAtingirLimite).not.toHaveBeenCalled()
  })

  it('resposta tardia com renovado: true depois do tempo limite, sem nova tentativa, também troca e publica', async () => {
    const aba = outraAba()
    const primeira = respostaPendente()
    const novoExpira = expiraEmDaqui(13 * HORA)
    iniciar({ 'POST /api/renovar-token': primeira.rota })

    await interagir()
    await avancar(61 * SEGUNDO)

    primeira.responder(respostaJson(renovadoApi('2|tardio', novoExpira)))
    await processar()

    expect(obterToken()).toBe('2|tardio')
    expect(aba.recebidas).toEqual([{ tipo: 'token-renovado', token: '2|tardio', expiraEm: novoExpira }])
  })
})
