import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, EVENTO_SESSAO_EXPIRADA, apiFetch } from '../services/api'
import { CHAVE_EXPIRA_EM, CHAVE_TOKEN, definirToken, limparToken, obterExpiraEm, obterToken } from '../services/sessao'
import {
  cabecalhoDaChamada,
  respostaErro,
  respostaJson,
  respostaPendente,
  rotaEmSequencia,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../test/apiFalsa'
import { iniciarRenovacaoSessao } from './renovacaoSessao'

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
  return { recebidas, publicar: (dados: unknown) => canal.postMessage(dados) }
}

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

async function processar(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
  await vi.advanceTimersByTimeAsync(0)
}

async function interagir(): Promise<void> {
  fireEvent.keyDown(document.body, { key: 'a' })
  await processar()
}

/**
 * F2.16 (a) e (b) — Renovação e sessão compartilhada entre abas por `BroadcastChannel` ("ped-sessao"; decisão de
 * 30/11/2026: o token continua em `sessionStorage`, RF-04). Contrato: orientação 4 de `POST /renovar-token` no
 * Swagger de produção 2026-11-30d (premiacoes.yaml).
 *
 * `iniciarRenovacaoSessao` (sem mudar a interface):
 * - em `renovado: true`, depois de trocar o token, publica `{ tipo: 'token-renovado', token, expiraEm }`
 *   (`publicarTokenRenovado`); `renovado: false`, 401, 403, 429 e rede não publicam;
 * - enquanto ativa, ouve o canal (`ouvirSessaoEntreAbas`): `token-renovado` de outra aba → adota o token e o
 *   "expira em" (`definirToken`, que grava no `sessionStorage` desta aba) e reagenda pela nova janela, sem
 *   chamar a renovação, sem `aoAtingirLimite` e sem `sessao-expirada`; depois de `parar()`, ignora o canal;
 * - (b) com o token adotado, uma requisição feita com o token antigo que recebe 401 "nao autenticado" é repetida
 *   com o token novo (repetição da F2.15 em `api.ts`) e não leva ao login;
 * - sem `BroadcastChannel` no ambiente, a renovação funciona como na F2.15, sem erro.
 */
describe('F2.16 — Renovação e sessão entre abas (BroadcastChannel)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>
  const paradas: Array<() => void> = []
  const aoAtingirLimite = vi.fn<(expiraEm: string) => void>()
  const ouvinteExpirada = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers({ now: AGORA })
    CanalFalso.abertos.clear()
    vi.stubGlobal('BroadcastChannel', CanalFalso)
    sessionStorage.clear()
    limparToken()
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    aoAtingirLimite.mockReset()
    ouvinteExpirada.mockReset()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, ouvinteExpirada)
  })

  afterEach(() => {
    for (const parar of paradas.splice(0)) parar()
    window.removeEventListener(EVENTO_SESSAO_EXPIRADA, ouvinteExpirada)
    CanalFalso.abertos.clear()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function iniciar(rotas: Record<string, RotaFalsa>, expiraEm: string | null = expiraEmDaqui(3 * HORA)): ChamadaRegistrada[] {
    definirToken('1|inicial', expiraEm)
    const chamadas = simularApi(fetchFalso, rotas)
    paradas.push(iniciarRenovacaoSessao({ aoAtingirLimite }))
    return chamadas
  }

  describe('a aba que renova publica o token novo', () => {
    it('renovado: true publica { tipo: "token-renovado", token, expiraEm } com o token e o "expira em" novos', async () => {
      const aba = outraAba()
      const novoExpira = expiraEmDaqui(13 * HORA)
      iniciar({ 'POST /api/renovar-token': () => respostaJson(renovadoApi('2|novo', novoExpira)) }, expiraEmDaqui(1 * HORA))

      await interagir()
      await processar()

      expect(obterToken()).toBe('2|novo')
      expect(aba.recebidas).toEqual([{ tipo: 'token-renovado', token: '2|novo', expiraEm: novoExpira }])
    })

    it.each<[string, RotaFalsa]>([
      ['renovado: false', () => respostaJson({ renovado: false, 'expira em': expiraEmDaqui(1 * HORA), mensagem: 'token ainda nao precisa ser renovado' })],
      ['401 (limite de 72 h)', () => respostaErro(401, 'sessao expirada; entre novamente')],
      ['403', () => respostaErro(403, 'colaborador desligado')],
      ['500', () => respostaErro(500)],
    ])('%s não publica nada', async (_caso, rota) => {
      const aba = outraAba()
      iniciar({ 'POST /api/renovar-token': rota }, expiraEmDaqui(1 * HORA))

      await interagir()
      await processar()

      expect(aba.recebidas).toEqual([])
    })
  })

  describe('outra aba renovou: esta aba adota o token', () => {
    it('grava o token e o "expira em" novos no sessionStorage desta aba, sem deslogar e sem chamar a renovação', async () => {
      const chamadas = iniciar({ 'POST /api/renovar-token': () => respostaJson(renovadoApi('9|nao-usar', expiraEmDaqui(20 * HORA))) })
      const novoExpira = expiraEmDaqui(15 * HORA)

      outraAba().publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: novoExpira })
      await processar()

      expect(obterToken()).toBe('3|outra')
      expect(obterExpiraEm()).toBe(novoExpira)
      expect(sessionStorage.getItem(CHAVE_TOKEN)).toBe('3|outra')
      expect(sessionStorage.getItem(CHAVE_EXPIRA_EM)).toBe(novoExpira)
      expect(renovacoes(chamadas)).toHaveLength(0)
      expect(ouvinteExpirada).not.toHaveBeenCalled()
      expect(aoAtingirLimite).not.toHaveBeenCalled()
    })

    it('reagenda pela nova janela: não renova na janela antiga; renova na nova, com o token adotado', async () => {
      const chamadas = iniciar({ 'POST /api/renovar-token': () => respostaJson(renovadoApi('4|depois', expiraEmDaqui(30 * HORA))) })
      outraAba().publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: expiraEmDaqui(15 * HORA) })
      await processar()

      // Janela antiga (expiraria em 3 h): 1 h 30 depois do início, com interação, não renova.
      await avancar(1 * HORA + 30 * MINUTO)
      await interagir()
      expect(renovacoes(chamadas)).toHaveLength(0)

      // Janela nova: faltando menos de 2 h para as 15 h, renova com o token adotado.
      await avancar(12 * HORA)
      await interagir()
      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(cabecalhoDaChamada(renovacoes(chamadas)[0], 'Authorization')).toBe('Bearer 3|outra')
    })

    it('token-renovado com expiraEm null: adota o token e deixa de renovar (sem "expira em")', async () => {
      const chamadas = iniciar({ 'POST /api/renovar-token': () => respostaJson(renovadoApi('4|depois', expiraEmDaqui(30 * HORA))) })
      outraAba().publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: null })
      await processar()

      expect(obterToken()).toBe('3|outra')
      expect(obterExpiraEm()).toBeNull()
      await avancar(1 * HORA + 30 * MINUTO)
      await interagir()
      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('depois de parar(), mensagens de outra aba são ignoradas', async () => {
      iniciar({})
      for (const parar of paradas.splice(0)) parar()

      outraAba().publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: expiraEmDaqui(15 * HORA) })
      await processar()

      expect(obterToken()).toBe('1|inicial')
    })
  })

  describe('(b) 401 de uma requisição feita com o token antigo', () => {
    it('outra aba publicou um token mais novo durante a requisição: a requisição é repetida com ele e não desloga', async () => {
      const pendente = respostaPendente()
      const chamadas = iniciar({ 'GET /api/ped/acesso': rotaEmSequencia(pendente.rota, () => respostaJson({ ok: true })) })

      const promessa = apiFetch<unknown>('/ped/acesso')
      await processar()
      outraAba().publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: expiraEmDaqui(15 * HORA) })
      await processar()
      pendente.responder(respostaJson({ message: 'Unauthenticated.', mensagem: 'nao autenticado' }, 401))

      await expect(promessa).resolves.toEqual({ ok: true })
      const gets = chamadas.filter((c) => c.caminho === '/api/ped/acesso')
      expect(gets.map((c) => cabecalhoDaChamada(c, 'Authorization'))).toEqual(['Bearer 1|inicial', 'Bearer 3|outra'])
      expect(ouvinteExpirada).not.toHaveBeenCalled()
      expect(obterToken()).toBe('3|outra')
    })

    it('sem token novo de outra aba, o 401 segue o fluxo de sessão expirada (como hoje)', async () => {
      iniciar({ 'GET /api/ped/acesso': () => respostaJson({ mensagem: 'nao autenticado' }, 401) })

      const erro = await apiFetch<unknown>('/ped/acesso').catch((falha: unknown) => falha)

      expect(erro).toBeInstanceOf(ApiError)
      expect(ouvinteExpirada).toHaveBeenCalledTimes(1)
    })
  })

  describe('ambiente sem BroadcastChannel', () => {
    it('a renovação funciona como na F2.15, sem erro', async () => {
      vi.stubGlobal('BroadcastChannel', undefined)
      const chamadas = iniciar(
        { 'POST /api/renovar-token': () => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))) },
        expiraEmDaqui(1 * HORA),
      )

      await interagir()
      await processar()

      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(obterToken()).toBe('2|novo')
    })
  })
})
