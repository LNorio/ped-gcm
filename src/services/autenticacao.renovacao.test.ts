import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cabecalhoDaChamada, respostaErro, respostaJson, respostaPendente, simularApi } from '../test/apiFalsa'
import { ApiError, EVENTO_SESSAO_EXPIRADA, MENSAGEM_RESPOSTA_INVALIDA, MENSAGEM_SEM_CONEXAO } from './api'
import { entrar, logout, renovarToken } from './autenticacao'
import { definirToken, limparToken, obterExpiraEm, obterToken } from './sessao'

/**
 * F2.15 — Renovação silenciosa da sessão e logout no back-end (D-4, no ar desde 26/11/2026).
 * Contrato (swagger premiacoes, 26/11/2026):
 * - `POST /valida-usuario` devolve também `"expira em"` (date-time com fuso, nullable);
 * - `POST /renovar-token` (sem corpo, com o token atual): `200 { renovado: true, token, "expira em", ... }`
 *   (token novo; o anterior é revogado) ou `200 { renovado: false, "expira em", mensagem }` (nada muda);
 *   `401 "sessao expirada; entre novamente"` no limite absoluto de 72 h; `403` colaborador desligado;
 *   `429` com `"segundos para tentar novamente"`;
 * - `POST /logout` (sem corpo) revoga o token usado na chamada.
 */
const EXPIRA_LOGIN = '2026-11-26T08:00:00-04:00'
const EXPIRA_RENOVADO = '2026-11-26T20:00:00-04:00'

function loginApi(sobrescrever: Record<string, unknown> = {}) {
  return {
    'id colaborador': 1,
    codigo: 'V001',
    funcao: 'Consultor de Vendas Interno',
    nome: 'Fulano de Tal',
    role: 'gerente',
    filial: '100',
    'quantidade de premiacoes': 3,
    'valor premiacoes': 1250,
    'precisa trocar senha': false,
    token: '1|exemplo',
    'expira em': EXPIRA_LOGIN,
    mensagem: 'usuario encontrado',
    ...sobrescrever,
  }
}

function renovadoApi(sobrescrever: Record<string, unknown> = {}) {
  return { renovado: true, ...loginApi({ token: '2|exemplo', 'expira em': EXPIRA_RENOVADO, mensagem: 'token renovado' }), ...sobrescrever }
}

describe('F2.15 — Renovação silenciosa da sessão e logout no back-end (serviço de autenticação)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>
  const ouvinte = vi.fn()

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    ouvinte.mockReset()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)
  })

  afterEach(() => {
    window.removeEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  describe('entrar: "expira em" do login', () => {
    it('guarda o "expira em" junto com o token (memória e sessionStorage)', async () => {
      simularApi(fetchFalso, { 'POST /api/valida-usuario': () => respostaJson(loginApi()) })

      await expect(entrar('fulano', 'segredo')).resolves.toBe('1|exemplo')

      expect(obterToken()).toBe('1|exemplo')
      expect(obterExpiraEm()).toBe(EXPIRA_LOGIN)
      expect(sessionStorage.getItem('ped.expiraEm')).toBe(EXPIRA_LOGIN)
    })

    it.each([
      ['nulo', { 'expira em': null }],
      ['ausente', { 'expira em': undefined }],
    ])('"expira em" %s: guarda o token e deixa "expira em" nulo', async (_caso, sobrescrever) => {
      simularApi(fetchFalso, { 'POST /api/valida-usuario': () => respostaJson(loginApi(sobrescrever)) })

      await entrar('fulano', 'segredo')

      expect(obterToken()).toBe('1|exemplo')
      expect(obterExpiraEm()).toBeNull()
      expect(sessionStorage.getItem('ped.expiraEm')).toBeNull()
    })

    it('um novo login sem "expira em" descarta o "expira em" do login anterior', async () => {
      definirToken('0|velho', EXPIRA_LOGIN)
      simularApi(fetchFalso, { 'POST /api/valida-usuario': () => respostaJson({ token: '1|exemplo' }) })

      await entrar('fulano', 'segredo')

      expect(obterExpiraEm()).toBeNull()
    })
  })

  describe('renovarToken()', () => {
    it('faz POST /api/renovar-token sem corpo, com o token atual no Authorization', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      const chamadas = simularApi(fetchFalso, { 'POST /api/renovar-token': () => respostaJson(renovadoApi()) })

      await renovarToken()

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('POST')
      expect(chamadas[0].caminho).toBe('/api/renovar-token')
      expect(chamadas[0].init?.body ?? undefined).toBeUndefined()
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer 1|exemplo')
    })

    it('renovado: true troca o token e o "expira em" da sessão e devolve { renovado: true, expiraEm }', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      simularApi(fetchFalso, { 'POST /api/renovar-token': () => respostaJson(renovadoApi()) })

      await expect(renovarToken()).resolves.toEqual({ renovado: true, expiraEm: EXPIRA_RENOVADO })

      expect(obterToken()).toBe('2|exemplo')
      expect(obterExpiraEm()).toBe(EXPIRA_RENOVADO)
      expect(sessionStorage.getItem('ped.token')).toBe('2|exemplo')
      expect(sessionStorage.getItem('ped.expiraEm')).toBe(EXPIRA_RENOVADO)
    })

    it('renovado: false mantém o token, guarda o "expira em" devolvido e devolve { renovado: false, expiraEm }', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      const devolvido = '2026-11-26T09:00:00-04:00'
      simularApi(fetchFalso, {
        'POST /api/renovar-token': () =>
          respostaJson({ renovado: false, 'expira em': devolvido, mensagem: 'token ainda nao precisa ser renovado' }),
      })

      await expect(renovarToken()).resolves.toEqual({ renovado: false, expiraEm: devolvido })

      expect(obterToken()).toBe('1|exemplo')
      expect(obterExpiraEm()).toBe(devolvido)
    })

    it('renovado: true sem token na resposta rejeita com "Resposta inválida do servidor." e mantém o token atual', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      simularApi(fetchFalso, { 'POST /api/renovar-token': () => respostaJson(renovadoApi({ token: undefined })) })

      await expect(renovarToken()).rejects.toMatchObject({ mensagem: MENSAGEM_RESPOSTA_INVALIDA })

      expect(obterToken()).toBe('1|exemplo')
      expect(obterExpiraEm()).toBe(EXPIRA_LOGIN)
    })

    it('401 (limite de 72 h) rejeita com ApiError 401 "sessao expirada; entre novamente", sem disparar "sessao-expirada" e sem limpar o token', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      simularApi(fetchFalso, { 'POST /api/renovar-token': () => respostaErro(401, 'sessao expirada; entre novamente') })

      const promessa = renovarToken()

      await expect(promessa).rejects.toBeInstanceOf(ApiError)
      await expect(promessa).rejects.toMatchObject({ status: 401, mensagem: 'sessao expirada; entre novamente' })
      expect(ouvinte).not.toHaveBeenCalled()
      expect(obterToken()).toBe('1|exemplo')
      expect(obterExpiraEm()).toBe(EXPIRA_LOGIN)
    })

    it('403 rejeita com ApiError 403, mantendo o token', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      simularApi(fetchFalso, {
        'POST /api/renovar-token': () => respostaErro(403, 'colaborador desligado da empresa - acesso bloqueado'),
      })

      await expect(renovarToken()).rejects.toMatchObject({ status: 403 })
      expect(obterToken()).toBe('1|exemplo')
    })

    it('429 rejeita com ApiError 429 e tentarNovamenteEm vindo de "segundos para tentar novamente"', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      simularApi(fetchFalso, {
        'POST /api/renovar-token': () =>
          respostaJson({ mensagem: 'muitas tentativas', 'segundos para tentar novamente': 30 }, 429),
      })

      await expect(renovarToken()).rejects.toMatchObject({ status: 429, tentarNovamenteEm: 30 })
      expect(obterToken()).toBe('1|exemplo')
    })

    it('falha de rede rejeita com ApiError status 0, mantendo o token', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))

      await expect(renovarToken()).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
      expect(obterToken()).toBe('1|exemplo')
    })
  })

  describe('logout()', () => {
    it('faz POST /api/logout sem corpo, com o token atual no Authorization', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      const chamadas = simularApi(fetchFalso, { 'POST /api/logout': () => respostaJson({ mensagem: 'logout realizado' }) })

      await logout()

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('POST')
      expect(chamadas[0].caminho).toBe('/api/logout')
      expect(chamadas[0].init?.body ?? undefined).toBeUndefined()
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer 1|exemplo')
    })

    it('usa o token do momento da chamada, mesmo que a sessão seja limpa logo em seguida', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      const pendente = respostaPendente()
      const chamadas = simularApi(fetchFalso, { 'POST /api/logout': pendente.rota })

      const promessa = logout()
      limparToken()
      pendente.responder(respostaJson({ mensagem: 'logout realizado' }))
      await promessa

      expect(chamadas).toHaveLength(1)
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer 1|exemplo')
    })

    it.each([
      ['401', () => respostaErro(401, 'Unauthenticated.')],
      ['500', () => respostaErro(500)],
    ])('resposta %s: resolve sem erro e não dispara "sessao-expirada"', async (_status, rota) => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      simularApi(fetchFalso, { 'POST /api/logout': rota })

      await expect(logout()).resolves.toBeUndefined()
      expect(ouvinte).not.toHaveBeenCalled()
    })

    it('falha de rede: resolve sem erro', async () => {
      definirToken('1|exemplo', EXPIRA_LOGIN)
      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))

      await expect(logout()).resolves.toBeUndefined()
      expect(ouvinte).not.toHaveBeenCalled()
    })
  })
})
