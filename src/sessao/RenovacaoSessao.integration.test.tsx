import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../services/sessao'
import {
  FILIAIS_API,
  acessoApi,
  cabecalhoDaChamada,
  respostaErro,
  respostaJson,
  respostaPendente,
  rotaEmSequencia,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../test/apiFalsa'
import { rotaInicioFalsa } from '../test/inicioFalsos'
import { renderizarApp } from '../test/renderizarApp'
import { usuarioRapido, type Usuario } from '../test/usuario'

/**
 * F2.15 — Renovação silenciosa da sessão e logout no back-end (integração: aplicação completa, só a rede
 * simulada). Fluxos: login → renovação → requisição seguinte com o token novo; recarga da página com o
 * "expira em" salvo; token trocado no meio de uma requisição; aviso do limite de 72 h; Sair com logout.
 */
const HORA = 60 * 60 * 1000
const TITULO_LOGIN = 'Programa de Excelência em Distribuição'
const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'
const TEXTO_AVISO = /Sua sessão termina às/

function expiraEmDaqui(ms: number): string {
  return new Date(Date.now() + ms).toISOString()
}

/** HH:MM local de um "expira em" (o horário exibido no aviso). */
function horaLocal(expiraEm: string): string {
  const data = new Date(expiraEm)
  return `${String(data.getHours()).padStart(2, '0')}:${String(data.getMinutes()).padStart(2, '0')}`
}

function chamadasDe(chamadas: ChamadaRegistrada[], metodo: string, caminho: string) {
  return chamadas.filter((chamada) => chamada.metodo === metodo && chamada.caminho === caminho)
}

function renovadoApi(token: string, expiraEm: string) {
  return {
    renovado: true,
    'id colaborador': 12,
    nome: 'Fulano',
    role: 'gerente',
    'precisa trocar senha': false,
    token,
    'expira em': expiraEm,
    mensagem: 'token renovado',
  }
}

describe('F2.15 — Renovação silenciosa da sessão e logout no back-end (integração)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function simular(rotas: Record<string, RotaFalsa>) {
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })),
      'GET /api/ped/inicio': rotaInicioFalsa('admin'),
      'GET /api/ped/tipos-apontamento': () => respostaJson([]),
      'POST /api/logout': () => respostaJson({ mensagem: 'logout realizado' }),
      ...rotas,
    })
  }

  async function entrar(user: Usuario) {
    await user.type(screen.getByLabelText('Usuário'), 'fulano')
    await user.type(screen.getByLabelText('Senha'), 'segredo')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByRole('heading', { level: 1, name: 'Início' })
  }

  /** Sessão salva (recarga da página) com o token e o "expira em". */
  function sessaoSalva(expiraEm: string) {
    sessionStorage.setItem('ped.token', '1|salvo')
    sessionStorage.setItem('ped.expiraEm', expiraEm)
  }

  describe('renovação', () => {
    it('login → renovação na interação perto do fim → a requisição seguinte sai com o token novo, sem recarregar a tela', async () => {
      const user = usuarioRapido()
      const chamadas = simular({
        'POST /api/valida-usuario': () => respostaJson({ token: '1|login', 'expira em': expiraEmDaqui(1 * HORA) }),
        'POST /api/renovar-token': () => respostaJson(renovadoApi('2|renovado', expiraEmDaqui(13 * HORA))),
      })
      renderizarApp('/')
      await entrar(user)
      const acessosAntes = chamadasDe(chamadas, 'GET', '/api/ped/acesso').length

      await user.click(screen.getByRole('heading', { level: 1, name: 'Início' }))

      await waitFor(() => expect(obterToken()).toBe('2|renovado'))
      const renovacoes = chamadasDe(chamadas, 'POST', '/api/renovar-token')
      expect(renovacoes).toHaveLength(1)
      expect(cabecalhoDaChamada(renovacoes[0], 'Authorization')).toBe('Bearer 1|login')
      expect(screen.getByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: TITULO_LOGIN })).not.toBeInTheDocument()
      expect(chamadasDe(chamadas, 'GET', '/api/ped/acesso')).toHaveLength(acessosAntes)

      await user.click(within(screen.getByRole('navigation', { name: 'Abas' })).getByRole('link', { name: /^Tipos/ }))
      await screen.findByRole('heading', { level: 1, name: 'Tipos' })

      const tipos = chamadasDe(chamadas, 'GET', '/api/ped/tipos-apontamento')
      expect(tipos.length).toBeGreaterThanOrEqual(1)
      expect(cabecalhoDaChamada(tipos[tipos.length - 1], 'Authorization')).toBe('Bearer 2|renovado')
      expect(chamadasDe(chamadas, 'POST', '/api/renovar-token')).toHaveLength(1)
    })

    it('login sem "expira em": nenhuma chamada de renovação', async () => {
      const user = usuarioRapido()
      const chamadas = simular({
        'POST /api/valida-usuario': () => respostaJson({ token: '1|login', 'expira em': null }),
        'POST /api/renovar-token': () => respostaJson(renovadoApi('2|renovado', expiraEmDaqui(13 * HORA))),
      })
      renderizarApp('/')
      await entrar(user)

      await user.click(screen.getByRole('heading', { level: 1, name: 'Início' }))
      await user.keyboard('a')

      expect(chamadasDe(chamadas, 'POST', '/api/renovar-token')).toHaveLength(0)
      expect(obterToken()).toBe('1|login')
    })

    it('recarga da página com o "expira em" salvo: renova na interação', async () => {
      const user = usuarioRapido()
      sessaoSalva(expiraEmDaqui(1 * HORA))
      const chamadas = simular({
        'POST /api/renovar-token': () => respostaJson(renovadoApi('2|renovado', expiraEmDaqui(13 * HORA))),
      })
      renderizarApp('/')
      await screen.findByRole('heading', { level: 1, name: 'Início' })

      await user.click(screen.getByRole('heading', { level: 1, name: 'Início' }))

      await waitFor(() => expect(obterToken()).toBe('2|renovado'))
      expect(cabecalhoDaChamada(chamadasDe(chamadas, 'POST', '/api/renovar-token')[0], 'Authorization')).toBe('Bearer 1|salvo')
      expect(sessionStorage.getItem('ped.token')).toBe('2|renovado')
    })

    it('requisição com o token antigo que recebe 401 depois da troca é repetida com o token novo, sem levar ao login', async () => {
      const user = usuarioRapido()
      sessaoSalva(expiraEmDaqui(1 * HORA))
      const tiposPendente = respostaPendente()
      const chamadas = simular({
        'POST /api/renovar-token': () => respostaJson(renovadoApi('2|renovado', expiraEmDaqui(13 * HORA))),
        'GET /api/ped/tipos-apontamento': rotaEmSequencia(tiposPendente.rota, () => respostaJson([])),
      })
      const { roteador } = renderizarApp('/')
      await screen.findByRole('heading', { level: 1, name: 'Início' })

      await act(async () => {
        await roteador.navigate('/tipos')
      })
      await waitFor(() => expect(chamadasDe(chamadas, 'GET', '/api/ped/tipos-apontamento')).toHaveLength(1))
      expect(cabecalhoDaChamada(chamadasDe(chamadas, 'GET', '/api/ped/tipos-apontamento')[0], 'Authorization')).toBe(
        'Bearer 1|salvo',
      )

      await user.keyboard('a')
      await waitFor(() => expect(obterToken()).toBe('2|renovado'))
      await act(async () => {
        tiposPendente.responder(respostaErro(401, 'Unauthenticated.'))
      })

      await waitFor(() => expect(chamadasDe(chamadas, 'GET', '/api/ped/tipos-apontamento')).toHaveLength(2))
      const repeticao = chamadasDe(chamadas, 'GET', '/api/ped/tipos-apontamento')[1]
      expect(cabecalhoDaChamada(repeticao, 'Authorization')).toBe('Bearer 2|renovado')
      expect(await screen.findByRole('heading', { level: 1, name: 'Tipos' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: TITULO_LOGIN })).not.toBeInTheDocument()
      expect(screen.queryByText(MENSAGEM_SESSAO_EXPIRADA)).not.toBeInTheDocument()
      expect(obterToken()).toBe('2|renovado')
    })
  })

  describe('limite absoluto de 72 horas (401 do renovar-token)', () => {
    it('mantém a sessão e mostra o aviso persistente "Sua sessão termina às HH:MM..." até a sessão acabar', async () => {
      const user = usuarioRapido()
      const expiraEm = expiraEmDaqui(1 * HORA)
      sessaoSalva(expiraEm)
      const chamadas = simular({
        'POST /api/renovar-token': () => respostaErro(401, 'sessao expirada; entre novamente'),
      })
      renderizarApp('/')
      await screen.findByRole('heading', { level: 1, name: 'Início' })

      await user.click(screen.getByRole('heading', { level: 1, name: 'Início' }))

      expect(
        await screen.findByText(
          `Sua sessão termina às ${horaLocal(expiraEm)}. Salve o que estiver fazendo e entre novamente antes desse horário.`,
        ),
      ).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
      expect(screen.queryByText(MENSAGEM_SESSAO_EXPIRADA)).not.toBeInTheDocument()
      expect(obterToken()).toBe('1|salvo')

      // Persistente: continua ao trocar de aba; e não há novas tentativas de renovar.
      await user.click(within(screen.getByRole('navigation', { name: 'Abas' })).getByRole('link', { name: /^Tipos/ }))
      await screen.findByRole('heading', { level: 1, name: 'Tipos' })
      await user.keyboard('a')

      expect(screen.getByText(TEXTO_AVISO)).toBeInTheDocument()
      expect(chamadasDe(chamadas, 'POST', '/api/renovar-token')).toHaveLength(1)
    })

    it('quando o token vence, a próxima requisição dá 401 e leva ao login com "Sua sessão expirou", sem o aviso', async () => {
      const user = usuarioRapido()
      sessaoSalva(expiraEmDaqui(1 * HORA))
      simular({
        'POST /api/renovar-token': () => respostaErro(401, 'sessao expirada; entre novamente'),
        'GET /api/ped/tipos-apontamento': () => respostaErro(401, 'Unauthenticated.'),
      })
      const { roteador } = renderizarApp('/')
      await screen.findByRole('heading', { level: 1, name: 'Início' })
      await user.click(screen.getByRole('heading', { level: 1, name: 'Início' }))
      await screen.findByText(TEXTO_AVISO)

      await act(async () => {
        await roteador.navigate('/tipos')
      })

      expect(await screen.findByRole('heading', { name: TITULO_LOGIN })).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
      expect(screen.queryByText(TEXTO_AVISO)).not.toBeInTheDocument()
      expect(obterToken()).toBeNull()
    })
  })

  describe('Sair', () => {
    it('chama POST /api/logout com o token atual e volta ao login na hora, sem esperar a resposta', async () => {
      const user = usuarioRapido()
      sessaoSalva(expiraEmDaqui(12 * HORA))
      const logout = respostaPendente()
      const chamadas = simular({ 'POST /api/logout': logout.rota })
      renderizarApp('/')
      await screen.findByRole('heading', { level: 1, name: 'Início' })

      await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Sair' }))

      expect(await screen.findByRole('heading', { name: TITULO_LOGIN })).toBeInTheDocument()
      expect(obterToken()).toBeNull()
      expect(sessionStorage.getItem('ped.token')).toBeNull()
      expect(sessionStorage.getItem('ped.expiraEm')).toBeNull()
      const logouts = chamadasDe(chamadas, 'POST', '/api/logout')
      expect(logouts).toHaveLength(1)
      expect(cabecalhoDaChamada(logouts[0], 'Authorization')).toBe('Bearer 1|salvo')

      await act(async () => {
        logout.responder(respostaJson({ mensagem: 'logout realizado' }))
      })
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('logout com 401: volta ao login sem o aviso "Sua sessão expirou"', async () => {
      const user = usuarioRapido()
      sessaoSalva(expiraEmDaqui(12 * HORA))
      simular({ 'POST /api/logout': () => respostaErro(401, 'Unauthenticated.') })
      renderizarApp('/')
      await screen.findByRole('heading', { level: 1, name: 'Início' })

      await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Sair' }))
      await screen.findByRole('heading', { name: TITULO_LOGIN })
      await act(async () => {
        await new Promise((resolver) => setTimeout(resolver, 20))
      })

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText(MENSAGEM_SESSAO_EXPIRADA)).not.toBeInTheDocument()
    })

    it('logout com falha de rede: volta ao login sem mensagem de erro', async () => {
      const user = usuarioRapido()
      sessaoSalva(expiraEmDaqui(12 * HORA))
      simular({
        'POST /api/logout': () => {
          throw new TypeError('Failed to fetch')
        },
      })
      renderizarApp('/')
      await screen.findByRole('heading', { level: 1, name: 'Início' })

      await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Sair' }))
      await screen.findByRole('heading', { name: TITULO_LOGIN })
      await act(async () => {
        await new Promise((resolver) => setTimeout(resolver, 20))
      })

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('Sair com o aviso do limite de 72 h: o aviso some e um novo login entra sem ele', async () => {
      const user = usuarioRapido()
      sessaoSalva(expiraEmDaqui(1 * HORA))
      simular({
        'POST /api/renovar-token': () => respostaErro(401, 'sessao expirada; entre novamente'),
        'POST /api/valida-usuario': () => respostaJson({ token: '3|novo', 'expira em': expiraEmDaqui(12 * HORA) }),
      })
      renderizarApp('/')
      await screen.findByRole('heading', { level: 1, name: 'Início' })
      await user.click(screen.getByRole('heading', { level: 1, name: 'Início' }))
      await screen.findByText(TEXTO_AVISO)

      await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Sair' }))
      await screen.findByRole('heading', { name: TITULO_LOGIN })
      expect(screen.queryByText(TEXTO_AVISO)).not.toBeInTheDocument()

      await entrar(user)

      expect(screen.queryByText(TEXTO_AVISO)).not.toBeInTheDocument()
      expect(obterToken()).toBe('3|novo')
    })
  })
})
