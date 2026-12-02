import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CANAL_SESSAO, ouvirSessaoEntreAbas, publicarLogout, publicarTokenRenovado, type MensagemSessao } from './sessaoEntreAbas'

/**
 * `BroadcastChannel` falso e determinístico: cada instância é uma "aba"; `postMessage` entrega uma cópia da
 * mensagem às outras instâncias abertas com o mesmo nome (nunca à própria), numa microtarefa, como o navegador
 * (que entrega de forma assíncrona). Aceita `onmessage` e `addEventListener('message')`.
 */
class CanalFalso extends EventTarget {
  static abertos = new Set<CanalFalso>()
  readonly name: string
  onmessage: ((evento: MessageEvent) => void) | null = null
  fechado = false

  constructor(nome: string) {
    super()
    this.name = nome
    CanalFalso.abertos.add(this)
  }

  postMessage(dados: unknown): void {
    if (this.fechado) throw new Error('canal fechado')
    const copia = structuredClone(dados)
    for (const outro of CanalFalso.abertos) {
      if (outro === this || outro.name !== this.name) continue
      queueMicrotask(() => outro.entregar(copia))
    }
  }

  entregar(dados: unknown): void {
    if (this.fechado) return
    const evento = new MessageEvent('message', { data: dados })
    this.onmessage?.(evento)
    this.dispatchEvent(evento)
  }

  close(): void {
    this.fechado = true
    CanalFalso.abertos.delete(this)
  }
}

/** Outra aba: um canal próprio com o nome informado, que registra o que recebe. */
function outraAba(nome = 'ped-sessao') {
  const canal = new CanalFalso(nome)
  const recebidas: unknown[] = []
  canal.onmessage = (evento) => recebidas.push(evento.data)
  return { canal, recebidas, publicar: (dados: unknown) => canal.postMessage(dados) }
}

const processar = () => new Promise<void>((resolver) => setTimeout(resolver, 0))

/**
 * F2.16 (a) — Sessão compartilhada entre abas por `BroadcastChannel` (decisão de 30/11/2026: mantém o token em
 * `sessionStorage`, RF-04). Módulo `src/sessao/sessaoEntreAbas.ts`:
 * - `CANAL_SESSAO = 'ped-sessao'` (nome fixo do canal);
 * - `type MensagemSessao = { tipo: 'token-renovado'; token: string; expiraEm: string | null } | { tipo: 'logout'; token: string }`;
 * - `publicarTokenRenovado(token, expiraEm)` e `publicarLogout(token)` publicam a mensagem às outras abas;
 *   (alterado em 01/12/2026) o logout identifica a sessão encerrada pelo token que estava em uso, para que só a aba
 *   com esse mesmo token saia — um login novo (outro token) em outra aba não é derrubado;
 * - `ouvirSessaoEntreAbas(ouvinte)` chama `ouvinte(mensagem)` para cada mensagem **válida** de outra aba e devolve
 *   a função que para de ouvir (e fecha o canal); mensagens fora do formato são ignoradas;
 * - sem `BroadcastChannel` no ambiente, tudo vira no-op, sem erro.
 */
describe('F2.16 — sessaoEntreAbas (BroadcastChannel "ped-sessao")', () => {
  const paradas: Array<() => void> = []

  beforeEach(() => {
    CanalFalso.abertos.clear()
    vi.stubGlobal('BroadcastChannel', CanalFalso)
  })

  afterEach(() => {
    for (const parar of paradas.splice(0)) parar()
    for (const canal of [...CanalFalso.abertos]) canal.close()
    vi.unstubAllGlobals()
  })

  it('CANAL_SESSAO é "ped-sessao"', () => {
    expect(CANAL_SESSAO).toBe('ped-sessao')
  })

  describe('publicar', () => {
    it('publicarTokenRenovado envia { tipo: "token-renovado", token, expiraEm } às outras abas', async () => {
      const aba = outraAba()

      publicarTokenRenovado('2|novo', '2026-11-30T20:00:00-04:00')
      await processar()

      expect(aba.recebidas).toEqual([{ tipo: 'token-renovado', token: '2|novo', expiraEm: '2026-11-30T20:00:00-04:00' }])
    })

    it('publicarTokenRenovado com expiraEm null envia expiraEm null', async () => {
      const aba = outraAba()

      publicarTokenRenovado('2|novo', null)
      await processar()

      expect(aba.recebidas).toEqual([{ tipo: 'token-renovado', token: '2|novo', expiraEm: null }])
    })

    it('publicarLogout(token) envia { tipo: "logout", token } com o token da sessão encerrada', async () => {
      const aba = outraAba()

      publicarLogout('1|encerrado')
      await processar()

      expect(aba.recebidas).toEqual([{ tipo: 'logout', token: '1|encerrado' }])
    })

    it('canais com outro nome não recebem', async () => {
      const estranha = outraAba('outro-canal')

      publicarLogout('1|encerrado')
      await processar()

      expect(estranha.recebidas).toEqual([])
    })
  })

  describe('ouvir', () => {
    it('entrega ao ouvinte as mensagens válidas de outra aba, na ordem', async () => {
      const ouvinte = vi.fn<(mensagem: MensagemSessao) => void>()
      paradas.push(ouvirSessaoEntreAbas(ouvinte))
      const aba = outraAba()

      aba.publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: '2026-12-01T08:00:00-04:00' })
      aba.publicar({ tipo: 'logout', token: '3|outra' })
      await processar()

      expect(ouvinte.mock.calls.map(([mensagem]) => mensagem)).toEqual([
        { tipo: 'token-renovado', token: '3|outra', expiraEm: '2026-12-01T08:00:00-04:00' },
        { tipo: 'logout', token: '3|outra' },
      ])
    })

    it.each<[string, unknown]>([
      ['null', null],
      ['texto', 'logout'],
      ['tipo desconhecido', { tipo: 'outra-coisa' }],
      ['token-renovado sem token', { tipo: 'token-renovado', expiraEm: null }],
      ['token-renovado com token vazio', { tipo: 'token-renovado', token: '', expiraEm: null }],
      ['token-renovado com token numérico', { tipo: 'token-renovado', token: 2, expiraEm: null }],
      ['token-renovado com expiraEm numérico', { tipo: 'token-renovado', token: '2|x', expiraEm: 10 }],
      ['logout sem token', { tipo: 'logout' }],
      ['logout com token vazio', { tipo: 'logout', token: '' }],
      ['logout com token numérico', { tipo: 'logout', token: 3 }],
      ['logout com token null', { tipo: 'logout', token: null }],
    ])('ignora mensagem fora do formato (%s)', async (_caso, dados) => {
      const ouvinte = vi.fn()
      paradas.push(ouvirSessaoEntreAbas(ouvinte))

      outraAba().publicar(dados)
      await processar()

      expect(ouvinte).not.toHaveBeenCalled()
    })

    it('token-renovado sem a chave expiraEm é aceito com expiraEm null', async () => {
      const ouvinte = vi.fn()
      paradas.push(ouvirSessaoEntreAbas(ouvinte))

      outraAba().publicar({ tipo: 'token-renovado', token: '3|outra' })
      await processar()

      expect(ouvinte).toHaveBeenCalledWith({ tipo: 'token-renovado', token: '3|outra', expiraEm: null })
    })

    it('logout com token é entregue com o token (desde 01/12/2026), sem chaves extras', async () => {
      const ouvinte = vi.fn()
      paradas.push(ouvirSessaoEntreAbas(ouvinte))

      outraAba().publicar({ tipo: 'logout', token: '1|encerrado', extra: 'x' })
      await processar()

      expect(ouvinte).toHaveBeenCalledTimes(1)
      expect(ouvinte).toHaveBeenCalledWith({ tipo: 'logout', token: '1|encerrado' })
    })

    it('a função devolvida para de ouvir e fecha o canal', async () => {
      const ouvinte = vi.fn()
      const parar = ouvirSessaoEntreAbas(ouvinte)
      const abertos = () => [...CanalFalso.abertos].filter((c) => c.name === 'ped-sessao').length
      const antes = abertos()
      expect(antes).toBeGreaterThan(0)

      parar()
      expect(abertos()).toBe(antes - 1)

      outraAba().publicar({ tipo: 'logout', token: '1|encerrado' })
      await processar()
      expect(ouvinte).not.toHaveBeenCalled()
    })

    it('o que a própria aba publica não volta para o seu ouvinte', async () => {
      const ouvinte = vi.fn()
      paradas.push(ouvirSessaoEntreAbas(ouvinte))

      publicarLogout('1|encerrado')
      await processar()

      expect(ouvinte).not.toHaveBeenCalled()
    })
  })

  describe('ambiente sem BroadcastChannel', () => {
    it('publicar e ouvir não lançam erro; parar também não', () => {
      vi.stubGlobal('BroadcastChannel', undefined)

      expect(() => publicarTokenRenovado('2|novo', null)).not.toThrow()
      expect(() => publicarLogout('1|encerrado')).not.toThrow()
      const parar = ouvirSessaoEntreAbas(vi.fn())
      expect(typeof parar).toBe('function')
      expect(() => parar()).not.toThrow()
    })
  })
})
