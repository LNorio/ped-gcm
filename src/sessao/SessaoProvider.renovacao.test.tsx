import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EVENTO_SESSAO_EXPIRADA } from '../services/api'
import { limparToken, obterExpiraEm, obterToken } from '../services/sessao'
import {
  FILIAIS_API,
  acessoApi,
  cabecalhoDaChamada,
  respostaErro,
  respostaJson,
  respostaPendente,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../test/apiFalsa'
import { usuarioRapido } from '../test/usuario'
import { SessaoProvider, useSessao } from './SessaoProvider'

/**
 * F2.15 — SessaoProvider com a renovação silenciosa e o logout no back-end.
 * - `useSessao()` expõe `terminoDaSessao: string | null`: o "expira em" (ISO) quando o `renovar-token`
 *   respondeu 401 (limite absoluto de 72 h); `null` nos demais casos. A sessão continua autenticada.
 * - A renovação só roda com a sessão autenticada e para ao sair ou ao expirar.
 * - `sair()` chama `POST /api/logout` com o token atual sem esperar a resposta, limpa a sessão na hora e
 *   ignora falha ou 401 do logout (sem "Sua sessão expirou").
 */
const HORA = 60 * 60 * 1000
const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'

const estadosExibidos: string[] = []

function Consumidor() {
  const sessao = useSessao()
  useEffect(() => {
    estadosExibidos.push(sessao.estado)
  }, [sessao.estado])
  const filial =
    sessao.filialSelecionada === 'todas' ? 'todas' : sessao.filialSelecionada === null ? '' : sessao.filialSelecionada.codigo
  return (
    <div>
      <output aria-label="Estado">{sessao.estado}</output>
      <output aria-label="Erro">{sessao.erro ?? ''}</output>
      <output aria-label="Filial">{filial}</output>
      <output aria-label="Término">{sessao.terminoDaSessao ?? ''}</output>
      <button type="button" onClick={() => sessao.entrar('fulano', 'segredo').catch(() => {})}>
        Entrar
      </button>
      <button type="button" onClick={() => sessao.sair()}>
        Sair
      </button>
      <button type="button" onClick={() => sessao.selecionarFilial('102')}>
        Escolher 102
      </button>
    </div>
  )
}

const estado = () => screen.getByRole('status', { name: 'Estado' })
const erro = () => screen.getByRole('status', { name: 'Erro' })
const filial = () => screen.getByRole('status', { name: 'Filial' })
const termino = () => screen.getByRole('status', { name: 'Término' })

function expiraEmDaqui(ms: number): string {
  return new Date(Date.now() + ms).toISOString()
}

function renovacoes(chamadas: ChamadaRegistrada[]) {
  return chamadas.filter((chamada) => chamada.caminho === '/api/renovar-token')
}

function logouts(chamadas: ChamadaRegistrada[]) {
  return chamadas.filter((chamada) => chamada.metodo === 'POST' && chamada.caminho === '/api/logout')
}

/** Interação do usuário (teclado) fora dos botões. */
async function interagir() {
  await act(async () => {
    fireEvent.keyDown(document.body, { key: 'a' })
    await Promise.resolve()
  })
}

const ACESSO_ADMIN = acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })

describe('F2.15 — Renovação silenciosa da sessão e logout no back-end (SessaoProvider)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    estadosExibidos.length = 0
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function simular(rotas: Record<string, RotaFalsa>, expiraEmLogin: string | null = expiraEmDaqui(1 * HORA)) {
    return simularApi(fetchFalso, {
      'POST /api/valida-usuario': () => respostaJson({ token: '1|login', 'expira em': expiraEmLogin }),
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

  describe('renovação', () => {
    it('expõe terminoDaSessao nulo numa sessão normal', async () => {
      simular({}, expiraEmDaqui(12 * HORA))
      await entrarNaSessao()

      expect(termino()).toHaveTextContent('')
      expect(obterExpiraEm()).not.toBeNull()
    })

    it('renovado: true troca o token sem recarregar a sessão: continua autenticado, com a mesma filial', async () => {
      const novoExpira = expiraEmDaqui(13 * HORA)
      const chamadas = simular({
        'POST /api/renovar-token': () => respostaJson({ renovado: true, token: '2|renovado', 'expira em': novoExpira }),
      })
      const user = await entrarNaSessao()
      await user.click(screen.getByRole('button', { name: 'Escolher 102' }))
      expect(filial()).toHaveTextContent('102')

      await interagir()

      await waitFor(() => expect(obterToken()).toBe('2|renovado'))
      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(cabecalhoDaChamada(renovacoes(chamadas)[0], 'Authorization')).toBe('Bearer 1|login')
      expect(obterExpiraEm()).toBe(novoExpira)
      expect(estado()).toHaveTextContent('autenticado')
      expect(filial()).toHaveTextContent('102')
      expect(erro()).toHaveTextContent('')
      expect(estadosExibidos.slice(estadosExibidos.indexOf('autenticado'))).toEqual(['autenticado'])
    })

    it('login sem "expira em": nenhuma renovação, mesmo com interação', async () => {
      const chamadas = simular(
        { 'POST /api/renovar-token': () => respostaJson({ renovado: true, token: '2|renovado', 'expira em': expiraEmDaqui(13 * HORA) }) },
        null,
      )
      await entrarNaSessao()

      await interagir()
      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(0)
      expect(obterToken()).toBe('1|login')
    })

    it('restauração (recarga da página) com o "expira em" salvo: renova na interação', async () => {
      sessionStorage.setItem('ped.token', '1|salvo')
      sessionStorage.setItem('ped.expiraEm', expiraEmDaqui(1 * HORA))
      const chamadas = simular({
        'POST /api/renovar-token': () => respostaJson({ renovado: true, token: '2|renovado', 'expira em': expiraEmDaqui(13 * HORA) }),
      })
      render(
        <SessaoProvider>
          <Consumidor />
        </SessaoProvider>,
      )
      await waitFor(() => expect(estado()).toHaveTextContent('autenticado'))

      await interagir()

      await waitFor(() => expect(renovacoes(chamadas)).toHaveLength(1))
      expect(cabecalhoDaChamada(renovacoes(chamadas)[0], 'Authorization')).toBe('Bearer 1|salvo')
      await waitFor(() => expect(obterToken()).toBe('2|renovado'))
    })
  })

  describe('401 do renovar-token (limite de 72 h)', () => {
    it('mantém a sessão autenticada, com o mesmo token, e expõe terminoDaSessao com o "expira em"', async () => {
      const expiraEm = expiraEmDaqui(1 * HORA)
      simular({ 'POST /api/renovar-token': () => respostaErro(401, 'sessao expirada; entre novamente') }, expiraEm)
      await entrarNaSessao()

      await interagir()

      await waitFor(() => expect(termino()).toHaveTextContent(expiraEm))
      expect(estado()).toHaveTextContent('autenticado')
      expect(erro()).toHaveTextContent('')
      expect(obterToken()).toBe('1|login')
    })

    it('quando o token vence, o 401 seguinte segue o fluxo de sessão expirada e terminoDaSessao volta a nulo', async () => {
      simular({ 'POST /api/renovar-token': () => respostaErro(401, 'sessao expirada; entre novamente') })
      await entrarNaSessao()
      await interagir()
      await waitFor(() => expect(termino()).not.toHaveTextContent(/^$/))

      act(() => {
        window.dispatchEvent(new Event(EVENTO_SESSAO_EXPIRADA))
      })

      expect(estado()).toHaveTextContent('anonimo')
      expect(erro()).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
      expect(termino()).toHaveTextContent('')
    })

    it('um novo login depois de sair volta com terminoDaSessao nulo', async () => {
      simular({ 'POST /api/renovar-token': () => respostaErro(401, 'sessao expirada; entre novamente') })
      const user = await entrarNaSessao()
      await interagir()
      await waitFor(() => expect(termino()).not.toHaveTextContent(/^$/))

      await user.click(screen.getByRole('button', { name: 'Sair' }))
      expect(termino()).toHaveTextContent('')
      await user.click(screen.getByRole('button', { name: 'Entrar' }))
      await waitFor(() => expect(estado()).toHaveTextContent('autenticado'))

      expect(termino()).toHaveTextContent('')
    })
  })

  describe('sair', () => {
    it('chama POST /api/logout com o token atual e limpa a sessão na hora, sem esperar a resposta', async () => {
      const pendente = respostaPendente()
      const chamadas = simular({ 'POST /api/logout': pendente.rota }, expiraEmDaqui(12 * HORA))
      const user = await entrarNaSessao()

      await user.click(screen.getByRole('button', { name: 'Sair' }))

      expect(estado()).toHaveTextContent('anonimo')
      expect(obterToken()).toBeNull()
      expect(obterExpiraEm()).toBeNull()
      expect(sessionStorage.getItem('ped.token')).toBeNull()
      expect(sessionStorage.getItem('ped.expiraEm')).toBeNull()
      expect(logouts(chamadas)).toHaveLength(1)
      expect(cabecalhoDaChamada(logouts(chamadas)[0], 'Authorization')).toBe('Bearer 1|login')

      pendente.responder(respostaJson({ mensagem: 'logout realizado' }))
    })

    it.each([
      ['401', () => respostaErro(401, 'Unauthenticated.')],
      ['500', () => respostaErro(500)],
      [
        'falha de rede',
        () => {
          throw new TypeError('Failed to fetch')
        },
      ],
    ] as Array<[string, RotaFalsa]>)('logout com %s: volta a "anonimo" sem mensagem de erro', async (_caso, rota) => {
      simular({ 'POST /api/logout': rota }, expiraEmDaqui(12 * HORA))
      const user = await entrarNaSessao()

      await user.click(screen.getByRole('button', { name: 'Sair' }))
      await act(async () => {
        await new Promise((resolver) => setTimeout(resolver, 20))
      })

      expect(estado()).toHaveTextContent('anonimo')
      expect(erro()).toHaveTextContent('')
    })

    it('depois de sair, interações não chamam a renovação', async () => {
      const chamadas = simular({
        'POST /api/renovar-token': () => respostaJson({ renovado: true, token: '2|renovado', 'expira em': expiraEmDaqui(13 * HORA) }),
      })
      const user = await entrarNaSessao()

      // O próprio clique em Sair é uma interação: conta só o que vier depois dele.
      await user.click(screen.getByRole('button', { name: 'Sair' }))
      const antes = renovacoes(chamadas).length
      await interagir()
      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(antes)
    })
  })

  describe('sessão expirada', () => {
    it('depois do evento "sessao-expirada", interações não chamam a renovação', async () => {
      const chamadas = simular({
        'POST /api/renovar-token': () => respostaJson({ renovado: true, token: '2|renovado', 'expira em': expiraEmDaqui(13 * HORA) }),
      })
      await entrarNaSessao()

      act(() => {
        window.dispatchEvent(new Event(EVENTO_SESSAO_EXPIRADA))
      })
      await interagir()

      expect(estado()).toHaveTextContent('anonimo')
      expect(renovacoes(chamadas)).toHaveLength(0)
    })
  })
})
