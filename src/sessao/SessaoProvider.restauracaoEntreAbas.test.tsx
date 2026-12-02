import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHAVE_TOKEN, definirToken, limparToken, obterToken } from '../services/sessao'
import {
  FILIAIS_API,
  acessoApi,
  respostaErro,
  respostaJson,
  respostaPendente,
  rotaEmSequencia,
  simularApi,
  type RespostaPendente,
} from '../test/apiFalsa'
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

async function esperarTarefas(): Promise<void> {
  await act(async () => {
    await new Promise((resolver) => setTimeout(resolver, 0))
    await new Promise((resolver) => setTimeout(resolver, 0))
  })
}

async function publicarDeOutraAba(dados: unknown): Promise<void> {
  const canal = new CanalFalso('ped-sessao')
  await act(async () => {
    canal.postMessage(dados)
    await new Promise((resolver) => setTimeout(resolver, 0))
  })
}

const HORA = 60 * 60 * 1000
const ACESSO_ADMIN = acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })
/** Acesso do login novo feito nesta aba depois do logout (diferente do acesso da sessão restaurada). */
const ACESSO_LOGIN_NOVO = acessoApi({ 'id colaborador': 34, nome: 'Beltrano', perfil: 'preenchedor' })

const estadosExibidos: string[] = []

function Consumidor() {
  const sessao = useSessao()
  estadosExibidos.push(sessao.estado)
  return (
    <div>
      <output aria-label="Estado">{sessao.estado}</output>
      <output aria-label="Erro">{sessao.erro ?? ''}</output>
      <output aria-label="Usuário">{sessao.acesso ? `${sessao.acesso.nome} (${sessao.acesso.perfil ?? 'sem perfil'})` : ''}</output>
      <button type="button" onClick={() => sessao.entrar('beltrano', 'segredo').catch(() => {})}>
        Entrar
      </button>
    </div>
  )
}

const estado = () => screen.getByRole('status', { name: 'Estado' })
const erro = () => screen.getByRole('status', { name: 'Erro' })
const usuario = () => screen.getByRole('status', { name: 'Usuário' })

/**
 * F2.16 (cobertura complementar, revisão de qualidade de 30/11/2026) — restauração da sessão (recarga com token
 * salvo) interrompida por logout em outra aba.
 * - Enquanto `GET /api/ped/acesso` da restauração espera, outra aba publica `{ tipo: 'logout', token }` com o
 *   mesmo token salvo: esta aba volta a `anonimo` e apaga o token (alterado em 01/12/2026: o logout identifica a
 *   sessão encerrada; com outro token, é ignorado e a restauração segue).
 * - A resposta tardia de `GET /api/ped/acesso` só é aplicada se ainda houver token: um 200 não reabre a sessão.
 * - Falha tardia (5xx, rede) sem token é ignorada: nenhuma mensagem de erro.
 */
describe('F2.16 — SessaoProvider: resposta tardia da restauração após logout em outra aba', () => {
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

  /** Monta com token salvo e `GET /api/ped/acesso` pendente; recebe o logout de outra aba durante a espera. */
  async function restaurarERecebeLogout(): Promise<RespostaPendente> {
    definirToken('1|salvo', new Date(Date.now() + 12 * HORA).toISOString())
    const pendente = respostaPendente()
    simularApi(fetchFalso, { 'GET /api/ped/acesso': pendente.rota })
    render(
      <SessaoProvider>
        <Consumidor />
      </SessaoProvider>,
    )
    expect(estado()).toHaveTextContent('carregando')
    await waitFor(() => expect(fetchFalso).toHaveBeenCalled())

    await publicarDeOutraAba({ tipo: 'logout', token: '1|salvo' })

    await waitFor(() => expect(estado()).toHaveTextContent('anonimo'))
    expect(obterToken()).toBeNull()
    estadosExibidos.length = 0
    return pendente
  }

  it('resposta 200 tardia de GET /api/ped/acesso não reabre a sessão: continua anonimo, sem token e sem mensagem', async () => {
    const pendente = await restaurarERecebeLogout()

    pendente.responder(respostaJson(ACESSO_ADMIN))
    await esperarTarefas()

    expect(estado()).toHaveTextContent('anonimo')
    expect(estadosExibidos).not.toContain('autenticado')
    expect(obterToken()).toBeNull()
    expect(sessionStorage.getItem(CHAVE_TOKEN)).toBeNull()
    expect(erro()).toHaveTextContent('')
  })

  it('resposta 500 tardia de GET /api/ped/acesso é ignorada: nenhuma mensagem de erro', async () => {
    const pendente = await restaurarERecebeLogout()

    pendente.responder(respostaErro(500, 'erro interno'))
    await esperarTarefas()

    expect(estado()).toHaveTextContent('anonimo')
    expect(obterToken()).toBeNull()
    expect(erro()).toHaveTextContent('')
  })

  it('falha de rede tardia de GET /api/ped/acesso é ignorada: nenhuma mensagem de erro', async () => {
    const pendente = await restaurarERecebeLogout()

    pendente.falhar(new TypeError('Failed to fetch'))
    await esperarTarefas()

    expect(estado()).toHaveTextContent('anonimo')
    expect(obterToken()).toBeNull()
    expect(erro()).toHaveTextContent('')
  })

  it('logout de outra aba com outro token durante a restauração é ignorado: a resposta 200 abre a sessão', async () => {
    definirToken('1|salvo', new Date(Date.now() + 12 * HORA).toISOString())
    const pendente = respostaPendente()
    simularApi(fetchFalso, { 'GET /api/ped/acesso': pendente.rota })
    render(
      <SessaoProvider>
        <Consumidor />
      </SessaoProvider>,
    )
    await waitFor(() => expect(fetchFalso).toHaveBeenCalled())

    await publicarDeOutraAba({ tipo: 'logout', token: '9|sessao-antiga' })

    expect(estado()).toHaveTextContent('carregando')
    expect(obterToken()).toBe('1|salvo')

    pendente.responder(respostaJson(ACESSO_ADMIN))
    await waitFor(() => expect(estado()).toHaveTextContent('autenticado'))
    expect(obterToken()).toBe('1|salvo')
    expect(erro()).toHaveTextContent('')
  })

  /**
   * Cobertura complementar de 01/12/2026 (correção do qualidade-testes): a restauração guarda o token do início e
   * ignora a resposta tardia quando o token atual mudou. Sequência: restauração pendente com '1|salvo' → outra aba
   * faz logout com o mesmo token → esta aba volta ao login → o usuário entra de novo ('2|novo') → só então chega a
   * resposta da restauração. Antes, a falha tardia apagava o token novo e mostrava erro; um 200 tardio aplicava o
   * acesso antigo.
   */
  describe('login novo feito antes da resposta tardia da restauração', () => {
    /** Restauração pendente → logout de outra aba com o mesmo token → login novo; devolve a restauração pendente. */
    async function restaurarSairPorOutraAbaEEntrarDeNovo(): Promise<RespostaPendente> {
      definirToken('1|salvo', new Date(Date.now() + 12 * HORA).toISOString())
      const pendente = respostaPendente()
      const chamadas = simularApi(fetchFalso, {
        // 1ª chamada: restauração (fica pendente); 2ª: login novo.
        'GET /api/ped/acesso': rotaEmSequencia(pendente.rota, () => respostaJson(ACESSO_LOGIN_NOVO)),
        'POST /api/valida-usuario': () => respostaJson({ token: '2|novo', 'expira em': new Date(Date.now() + 12 * HORA).toISOString() }),
      })
      const user = usuarioRapido()
      render(
        <SessaoProvider>
          <Consumidor />
        </SessaoProvider>,
      )
      expect(estado()).toHaveTextContent('carregando')
      await waitFor(() => expect(fetchFalso).toHaveBeenCalled())

      await publicarDeOutraAba({ tipo: 'logout', token: '1|salvo' })
      await waitFor(() => expect(estado()).toHaveTextContent('anonimo'))
      expect(obterToken()).toBeNull()

      await user.click(screen.getByRole('button', { name: 'Entrar' }))
      await waitFor(() => expect(estado()).toHaveTextContent('autenticado'))
      expect(obterToken()).toBe('2|novo')
      expect(usuario()).toHaveTextContent('Beltrano (preenchedor)')
      expect(chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/acesso')).toHaveLength(2)
      estadosExibidos.length = 0
      return pendente
    }

    it('falha 500 tardia da restauração não derruba o login novo: continua autenticado com o token novo e sem mensagem de erro', async () => {
      const pendente = await restaurarSairPorOutraAbaEEntrarDeNovo()

      pendente.responder(respostaErro(500, 'erro interno'))
      await esperarTarefas()

      expect(estado()).toHaveTextContent('autenticado')
      expect(estadosExibidos).not.toContain('anonimo')
      expect(obterToken()).toBe('2|novo')
      expect(sessionStorage.getItem(CHAVE_TOKEN)).toBe('2|novo')
      expect(usuario()).toHaveTextContent('Beltrano (preenchedor)')
      expect(erro()).toHaveTextContent('')
    })

    it('falha de rede tardia da restauração não derruba o login novo: continua autenticado com o token novo e sem mensagem de erro', async () => {
      const pendente = await restaurarSairPorOutraAbaEEntrarDeNovo()

      pendente.falhar(new TypeError('Failed to fetch'))
      await esperarTarefas()

      expect(estado()).toHaveTextContent('autenticado')
      expect(estadosExibidos).not.toContain('anonimo')
      expect(obterToken()).toBe('2|novo')
      expect(sessionStorage.getItem(CHAVE_TOKEN)).toBe('2|novo')
      expect(usuario()).toHaveTextContent('Beltrano (preenchedor)')
      expect(erro()).toHaveTextContent('')
    })

    it('resposta 200 tardia da restauração não troca o acesso do login novo', async () => {
      const pendente = await restaurarSairPorOutraAbaEEntrarDeNovo()

      pendente.responder(respostaJson(ACESSO_ADMIN))
      await esperarTarefas()

      expect(estado()).toHaveTextContent('autenticado')
      expect(usuario()).toHaveTextContent('Beltrano (preenchedor)')
      expect(usuario()).not.toHaveTextContent('admin')
      expect(obterToken()).toBe('2|novo')
      expect(erro()).toHaveTextContent('')
    })
  })
})
