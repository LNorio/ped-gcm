import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { definirToken, limparToken, obterExpiraEm, obterToken } from '../services/sessao'
import {
  respostaErro,
  respostaJson,
  respostaPendente,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../test/apiFalsa'
import { iniciarRenovacaoSessao } from './renovacaoSessao'

/**
 * F2.16 — Renovação ao voltar à aba e uma renovação por vez (D-4; orientações 4 e 5 de `POST /renovar-token`
 * no Swagger de produção 2026-11-30d, `premiacoes.yaml`: "Faça uma renovação por vez" e "Tente renovar também
 * ao voltar de suspensão do computador ou ao reabrir a aba, se o horário agendado já passou").
 *
 * Extensão de `iniciarRenovacaoSessao` (F2.15), sem mudar a interface:
 * - `visibilitychange` com `document.visibilityState === 'visible'` (o usuário voltou à aba) conta como
 *   interação: se o horário agendado da renovação já passou (faltam 2 h ou menos para o "expira em"), o token
 *   não expirou e não há bloqueio (429/intervalo mínimo), renova na hora, mesmo sem mouse/teclado nos últimos
 *   30 minutos. Fora da janela não renova; `visibilitychange` para `hidden` não faz nada.
 * - Voltar do sono com a aba visível não gera evento de visibilidade: continua valendo a regra da F2.15 (a
 *   primeira interação depois de acordar renova, se o token ainda vale).
 * - Uma renovação por vez **no módulo**: mesmo com duas execuções de `iniciarRenovacaoSessao` ativas (ex.: efeito
 *   duplicado), nunca há duas chamadas a `POST /renovar-token` ao mesmo tempo.
 * - Depois de `parar()`, voltar à aba não renova; depois do 401 (limite de 72 h), também não.
 */
const MINUTO = 60 * 1000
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

async function processarRespostas(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
  await vi.advanceTimersByTimeAsync(0)
}

let visibilidade: DocumentVisibilityState = 'visible'

/** Muda a visibilidade da aba e dispara `visibilitychange` em `document`. */
async function mudarVisibilidade(estado: DocumentVisibilityState): Promise<void> {
  visibilidade = estado
  document.dispatchEvent(new Event('visibilitychange'))
  await processarRespostas()
}

describe('F2.16 — Renovação ao voltar à aba e uma renovação por vez', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>
  const paradas: Array<() => void> = []
  const aoAtingirLimite = vi.fn<(expiraEm: string) => void>()

  beforeEach(() => {
    vi.useFakeTimers({ now: AGORA })
    sessionStorage.clear()
    limparToken()
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    aoAtingirLimite.mockReset()
    visibilidade = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibilidade })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => visibilidade === 'hidden' })
  })

  afterEach(() => {
    for (const parar of paradas.splice(0)) parar()
    Reflect.deleteProperty(document, 'visibilityState')
    Reflect.deleteProperty(document, 'hidden')
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function iniciar(rotaRenovar: RotaFalsa, expiraEm: string = expiraEmDaqui(3 * HORA)): ChamadaRegistrada[] {
    definirToken('1|inicial', expiraEm)
    const chamadas = simularApi(fetchFalso, { 'POST /api/renovar-token': rotaRenovar })
    paradas.push(iniciarRenovacaoSessao({ aoAtingirLimite }))
    return chamadas
  }

  describe('voltar à aba (visibilitychange → visible)', () => {
    it('aba oculta quando a janela começou: ao voltar, renova na hora, sem esperar interação', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(14 * HORA))))
      await mudarVisibilidade('hidden')

      await avancar(1 * HORA + 30 * MINUTO)
      await processarRespostas()
      expect(renovacoes(chamadas)).toHaveLength(0)

      await mudarVisibilidade('visible')

      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(obterToken()).toBe('2|novo')
      expect(obterExpiraEm()).toBe(expiraEmDaqui(14 * HORA))
    })

    it('voltar à aba fora da janela (horário agendado ainda não passou) não renova', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(14 * HORA))))
      await mudarVisibilidade('hidden')
      await avancar(30 * MINUTO)

      await mudarVisibilidade('visible')

      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('voltar à aba com o token já expirado não renova', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(14 * HORA))))
      await mudarVisibilidade('hidden')
      await avancar(3 * HORA + 1 * MINUTO)

      await mudarVisibilidade('visible')

      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('esconder a aba (hidden) não renova, mesmo dentro da janela', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(14 * HORA))))
      await avancar(1 * HORA + 30 * MINUTO)

      await mudarVisibilidade('hidden')

      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('depois de renovar ao voltar, a próxima renovação segue o novo "expira em" (não renova de novo ao voltar outra vez)', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(14 * HORA))))
      await mudarVisibilidade('hidden')
      await avancar(1 * HORA + 30 * MINUTO)
      await mudarVisibilidade('visible')
      expect(renovacoes(chamadas)).toHaveLength(1)

      await mudarVisibilidade('hidden')
      await avancar(5 * MINUTO)
      await mudarVisibilidade('visible')

      expect(renovacoes(chamadas)).toHaveLength(1)
    })

    it('depois de parar(), voltar à aba não renova', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(14 * HORA))))
      await mudarVisibilidade('hidden')
      await avancar(1 * HORA + 30 * MINUTO)

      for (const parar of paradas.splice(0)) parar()
      await mudarVisibilidade('visible')

      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('depois do 401 do limite de 72 h, voltar à aba não tenta renovar de novo', async () => {
      const chamadas = iniciar(() => respostaErro(401, 'sessao expirada; entre novamente'), expiraEmDaqui(1 * HORA))
      await mudarVisibilidade('hidden')
      await mudarVisibilidade('visible')
      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(aoAtingirLimite).toHaveBeenCalledTimes(1)

      await mudarVisibilidade('hidden')
      await avancar(10 * MINUTO)
      await mudarVisibilidade('visible')

      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(aoAtingirLimite).toHaveBeenCalledTimes(1)
    })
  })

  describe('voltar do sono com a aba visível', () => {
    it('a primeira interação depois de acordar renova, se o token ainda vale', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(14 * HORA))))
      await avancar(2 * HORA)
      await processarRespostas()
      expect(renovacoes(chamadas)).toHaveLength(0)

      fireEvent.mouseMove(document.body)
      await processarRespostas()

      expect(renovacoes(chamadas)).toHaveLength(1)
    })
  })

  describe('uma renovação por vez', () => {
    it('voltar à aba e interagir com a renovação em andamento não fazem outra chamada', async () => {
      const pendente = respostaPendente()
      const chamadas = iniciar(pendente.rota, expiraEmDaqui(1 * HORA))

      await mudarVisibilidade('hidden')
      await mudarVisibilidade('visible')
      fireEvent.keyDown(document.body, { key: 'a' })
      await mudarVisibilidade('hidden')
      await mudarVisibilidade('visible')
      await avancar(1 * MINUTO)

      expect(renovacoes(chamadas)).toHaveLength(1)

      pendente.responder(respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))
      await processarRespostas()
      expect(obterToken()).toBe('2|novo')
    })

    it('com duas execuções de iniciarRenovacaoSessao ativas, só uma chamada é feita por vez', async () => {
      const pendente = respostaPendente()
      const chamadas = iniciar(pendente.rota, expiraEmDaqui(1 * HORA))
      paradas.push(iniciarRenovacaoSessao({ aoAtingirLimite }))

      await mudarVisibilidade('hidden')
      await mudarVisibilidade('visible')
      fireEvent.keyDown(document.body, { key: 'a' })
      await processarRespostas()

      expect(renovacoes(chamadas)).toHaveLength(1)

      pendente.responder(respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))
      await processarRespostas()
      expect(obterToken()).toBe('2|novo')
      expect(renovacoes(chamadas)).toHaveLength(1)
    })
  })
})
