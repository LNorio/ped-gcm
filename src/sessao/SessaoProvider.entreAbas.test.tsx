import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHAVE_TOKEN, limparToken, obterToken } from '../services/sessao'
import { FILIAIS_API, acessoApi, respostaJson, simularApi, type ChamadaRegistrada, type RotaFalsa } from '../test/apiFalsa'
import { usuarioRapido } from '../test/usuario'
import { SessaoProvider, useSessao } from './SessaoProvider'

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
  return {
    recebidas,
    publicar: async (dados: unknown) => {
      await act(async () => {
        canal.postMessage(dados)
        await new Promise((resolver) => setTimeout(resolver, 0))
      })
    },
  }
}

const HORA = 60 * 60 * 1000
const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'
const ACESSO_ADMIN = acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })

const estadosExibidos: string[] = []

function Consumidor() {
  const sessao = useSessao()
  estadosExibidos.push(sessao.estado)
  return (
    <div>
      <output aria-label="Estado">{sessao.estado}</output>
      <output aria-label="Erro">{sessao.erro ?? ''}</output>
      <button type="button" onClick={() => sessao.entrar('fulano', 'segredo').catch(() => {})}>
        Entrar
      </button>
      <button type="button" onClick={() => sessao.sair()}>
        Sair
      </button>
    </div>
  )
}

const estado = () => screen.getByRole('status', { name: 'Estado' })
const erro = () => screen.getByRole('status', { name: 'Erro' })

function logouts(chamadas: ChamadaRegistrada[]) {
  return chamadas.filter((chamada) => chamada.metodo === 'POST' && chamada.caminho === '/api/logout')
}

/**
 * F2.16 (a) — SessaoProvider com a sessão compartilhada entre abas (`BroadcastChannel` "ped-sessao"; decisão de
 * 30/11/2026, o token continua em `sessionStorage`).
 * - Outra aba publica `{ tipo: 'token-renovado', token, expiraEm }`: esta aba adota o token (grava no seu
 *   `sessionStorage`) e continua `autenticado`, sem passar por "carregando" e sem mensagem.
 * - Outra aba publica `{ tipo: 'logout', token }` com o MESMO token desta aba: esta aba limpa a sessão (token,
 *   "expira em", acesso, filial) e volta a `anonimo` (tela de login), sem chamar `POST /api/logout` de novo e sem
 *   "Sua sessão expirou".
 * - Alterado em 01/12/2026 (revisão de qualidade de 30/11/2026): logout com OUTRO token (sessão antiga, enquanto
 *   esta aba fez um login novo) ou sem token é ignorado — a sessão desta aba continua. Se esta aba adotou o token
 *   renovado por outra aba e aquela aba sai, o token é o mesmo e esta aba também sai.
 * - `sair()` publica `{ tipo: 'logout', token }` com o token que estava em uso (`publicarLogout(token)`), além do
 *   que já fazia (F2.15).
 * - Sem `BroadcastChannel`: login, sessão e `sair()` funcionam como hoje, sem erro.
 */
describe('F2.16 — SessaoProvider: sessão compartilhada entre abas', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    CanalFalso.abertos.clear()
    vi.stubGlobal('BroadcastChannel', CanalFalso)
    sessionStorage.clear()
    limparToken()
    estadosExibidos.length = 0
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    CanalFalso.abertos.clear()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function simular(rotas: Record<string, RotaFalsa> = {}) {
    return simularApi(fetchFalso, {
      'POST /api/valida-usuario': () => respostaJson({ token: '1|login', 'expira em': new Date(Date.now() + 12 * HORA).toISOString() }),
      'GET /api/ped/acesso': () => respostaJson(ACESSO_ADMIN),
      'POST /api/logout': () => respostaJson({ mensagem: 'logout realizado' }),
      ...rotas,
    })
  }

  async function entrarNaSessao() {
    const user = usuarioRapido()
    render(
      <SessaoProvider>
        <Consumidor />
      </SessaoProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(estado()).toHaveTextContent('autenticado'))
    return user
  }

  it('token renovado por outra aba: adota o token e continua autenticado, sem "carregando"', async () => {
    simular()
    await entrarNaSessao()
    estadosExibidos.length = 0

    await outraAba().publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: new Date(Date.now() + 14 * HORA).toISOString() })

    expect(obterToken()).toBe('3|outra')
    expect(sessionStorage.getItem(CHAVE_TOKEN)).toBe('3|outra')
    expect(estado()).toHaveTextContent('autenticado')
    expect(estadosExibidos).not.toContain('carregando')
    expect(estadosExibidos).not.toContain('anonimo')
    expect(erro()).toHaveTextContent('')
  })

  it('logout em outra aba com o mesmo token: esta aba volta ao login, limpa a sessão e não chama POST /api/logout de novo', async () => {
    const chamadas = simular()
    await entrarNaSessao()

    await outraAba().publicar({ tipo: 'logout', token: '1|login' })

    await waitFor(() => expect(estado()).toHaveTextContent('anonimo'))
    expect(obterToken()).toBeNull()
    expect(sessionStorage.getItem(CHAVE_TOKEN)).toBeNull()
    expect(logouts(chamadas)).toHaveLength(0)
    expect(erro()).not.toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
  })

  it('logout de outra aba com outro token (sessão antiga): esta aba, com login novo, continua autenticada', async () => {
    const chamadas = simular()
    await entrarNaSessao()
    estadosExibidos.length = 0

    await outraAba().publicar({ tipo: 'logout', token: '9|sessao-antiga' })

    expect(estado()).toHaveTextContent('autenticado')
    expect(obterToken()).toBe('1|login')
    expect(sessionStorage.getItem(CHAVE_TOKEN)).toBe('1|login')
    expect(estadosExibidos).not.toContain('anonimo')
    expect(logouts(chamadas)).toHaveLength(0)
    expect(erro()).toHaveTextContent('')
  })

  it('logout de outra aba sem token (formato antigo) é ignorado: a sessão continua', async () => {
    simular()
    await entrarNaSessao()

    await outraAba().publicar({ tipo: 'logout' })

    expect(estado()).toHaveTextContent('autenticado')
    expect(obterToken()).toBe('1|login')
  })

  it('token adotado de outra aba e logout daquela aba com esse token: esta aba também sai', async () => {
    simular()
    await entrarNaSessao()
    const aba = outraAba()

    await aba.publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: new Date(Date.now() + 14 * HORA).toISOString() })
    expect(obterToken()).toBe('3|outra')
    await aba.publicar({ tipo: 'logout', token: '3|outra' })

    await waitFor(() => expect(estado()).toHaveTextContent('anonimo'))
    expect(obterToken()).toBeNull()
    expect(erro()).not.toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
  })

  it('token adotado de outra aba e logout com o token anterior (já trocado): a sessão continua', async () => {
    simular()
    await entrarNaSessao()
    const aba = outraAba()

    await aba.publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: new Date(Date.now() + 14 * HORA).toISOString() })
    await aba.publicar({ tipo: 'logout', token: '1|login' })

    expect(estado()).toHaveTextContent('autenticado')
    expect(obterToken()).toBe('3|outra')
  })

  it('sair() publica { tipo: "logout", token } com o token em uso, além de chamar POST /api/logout', async () => {
    const chamadas = simular()
    const user = await entrarNaSessao()
    const aba = outraAba()

    await user.click(screen.getByRole('button', { name: 'Sair' }))
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 0))
    })

    expect(estado()).toHaveTextContent('anonimo')
    expect(aba.recebidas).toContainEqual({ tipo: 'logout', token: '1|login' })
    expect(aba.recebidas).not.toContainEqual({ tipo: 'logout' })
    expect(logouts(chamadas)).toHaveLength(1)
  })

  it('sair() depois de adotar o token renovado por outra aba publica o token adotado', async () => {
    simular()
    const user = await entrarNaSessao()
    const aba = outraAba()
    await aba.publicar({ tipo: 'token-renovado', token: '3|outra', expiraEm: new Date(Date.now() + 14 * HORA).toISOString() })

    await user.click(screen.getByRole('button', { name: 'Sair' }))
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 0))
    })

    expect(estado()).toHaveTextContent('anonimo')
    expect(aba.recebidas).toContainEqual({ tipo: 'logout', token: '3|outra' })
  })

  it('logout de outra aba sem sessão aberta nesta aba não causa erro', async () => {
    simular()
    render(
      <SessaoProvider>
        <Consumidor />
      </SessaoProvider>,
    )

    await outraAba().publicar({ tipo: 'logout', token: '1|qualquer' })

    expect(estado()).toHaveTextContent('anonimo')
    expect(erro()).toHaveTextContent('')
  })

  it('sem BroadcastChannel: entrar e sair funcionam como hoje, sem erro', async () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    const chamadas = simular()
    const user = await entrarNaSessao()

    await user.click(screen.getByRole('button', { name: 'Sair' }))

    expect(estado()).toHaveTextContent('anonimo')
    expect(logouts(chamadas)).toHaveLength(1)
  })
})
