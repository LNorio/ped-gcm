import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { respostaErro, respostaJson } from '../test/apiFalsa'
import { ApiError, EVENTO_SESSAO_EXPIRADA, apiFetch, apiFetchArquivo } from './api'
import { definirToken, limparToken } from './sessao'

/**
 * F2.15 — cliente HTTP diante da renovação silenciosa do token:
 * - `notificarSessaoExpirada: false` (usado por `POST /renovar-token` e `POST /logout`): um 401 rejeita com
 *   `ApiError` 401, mas NÃO dispara `EVENTO_SESSAO_EXPIRADA`;
 * - token trocado no meio da requisição: se a requisição feita com o token antigo receber 401 depois que o
 *   token da sessão já foi trocado (renovação), ela é repetida UMA vez com o token novo, em vez de disparar a
 *   expiração da sessão.
 */
function autorizacao(chamada: Parameters<typeof fetch> | undefined): string | null {
  return new Headers(chamada?.[1]?.headers).get('Authorization')
}

/** Resposta controlada pelo teste: a promessa só resolve quando `responder` é chamado. */
function respostaControlada() {
  let responder: (resposta: Response) => void = () => {}
  const promessa = new Promise<Response>((resolve) => {
    responder = resolve
  })
  return { promessa, responder: (resposta: Response) => responder(resposta) }
}

describe('F2.15 — Renovação silenciosa da sessão: cliente HTTP', () => {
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

  describe('opção notificarSessaoExpirada: false', () => {
    it('um 401 rejeita com ApiError 401 e a mensagem da API, sem disparar "sessao-expirada"', async () => {
      definirToken('1|antigo')
      fetchFalso.mockResolvedValue(respostaErro(401, 'sessao expirada; entre novamente'))

      const promessa = apiFetch('/renovar-token', { method: 'POST', notificarSessaoExpirada: false })

      await expect(promessa).rejects.toBeInstanceOf(ApiError)
      await expect(promessa).rejects.toMatchObject({ status: 401, mensagem: 'sessao expirada; entre novamente' })
      expect(ouvinte).not.toHaveBeenCalled()
    })

    it('sem a opção, o 401 de requisição autenticada continua disparando "sessao-expirada"', async () => {
      definirToken('1|antigo')
      fetchFalso.mockResolvedValue(respostaErro(401))

      await expect(apiFetch('/ped/acesso')).rejects.toMatchObject({ status: 401 })

      expect(ouvinte).toHaveBeenCalledTimes(1)
    })
  })

  describe('token trocado pela renovação no meio da requisição', () => {
    it('401 com o token antigo depois da troca: repete uma vez com o token novo e devolve a resposta, sem "sessao-expirada"', async () => {
      definirToken('1|antigo')
      const primeira = respostaControlada()
      fetchFalso.mockReturnValueOnce(primeira.promessa).mockResolvedValueOnce(respostaJson({ ok: true }))

      const promessa = apiFetch<{ ok: boolean }>('/ped/inicio')
      definirToken('2|novo', '2026-11-26T20:00:00-04:00')
      primeira.responder(respostaErro(401))

      await expect(promessa).resolves.toEqual({ ok: true })
      expect(fetchFalso).toHaveBeenCalledTimes(2)
      expect(autorizacao(fetchFalso.mock.calls[0])).toBe('Bearer 1|antigo')
      expect(autorizacao(fetchFalso.mock.calls[1])).toBe('Bearer 2|novo')
      expect(String(fetchFalso.mock.calls[1][0])).toBe(String(fetchFalso.mock.calls[0][0]))
      expect(ouvinte).not.toHaveBeenCalled()
    })

    it('a repetição mantém o método e o corpo da requisição original', async () => {
      definirToken('1|antigo')
      const primeira = respostaControlada()
      fetchFalso.mockReturnValueOnce(primeira.promessa).mockResolvedValueOnce(respostaJson({ id: 5 }))

      const promessa = apiFetch('/ped/apontamentos', { method: 'POST', body: { nome: 'Apontamento' } })
      definirToken('2|novo')
      primeira.responder(respostaErro(401))
      await promessa

      const repeticao = fetchFalso.mock.calls[1][1]
      expect(repeticao?.method).toBe('POST')
      expect(repeticao?.body).toBe(JSON.stringify({ nome: 'Apontamento' }))
    })

    it('repete só uma vez: se a repetição com o token novo também receber 401, segue o fluxo de sessão expirada', async () => {
      definirToken('1|antigo')
      const primeira = respostaControlada()
      fetchFalso.mockReturnValueOnce(primeira.promessa).mockResolvedValue(respostaErro(401))

      const promessa = apiFetch('/ped/inicio')
      definirToken('2|novo')
      primeira.responder(respostaErro(401))

      await expect(promessa).rejects.toMatchObject({ status: 401 })
      expect(fetchFalso).toHaveBeenCalledTimes(2)
      expect(ouvinte).toHaveBeenCalledTimes(1)
    })

    it('401 sem troca de token (o mesmo token da requisição): não repete e dispara "sessao-expirada"', async () => {
      definirToken('1|antigo')
      fetchFalso.mockResolvedValue(respostaErro(401))

      await expect(apiFetch('/ped/inicio')).rejects.toMatchObject({ status: 401 })

      expect(fetchFalso).toHaveBeenCalledTimes(1)
      expect(ouvinte).toHaveBeenCalledTimes(1)
    })

    it('401 depois de a sessão ser limpa (sair no meio da requisição): não repete', async () => {
      definirToken('1|antigo')
      const primeira = respostaControlada()
      fetchFalso.mockReturnValueOnce(primeira.promessa).mockResolvedValue(respostaJson({ ok: true }))

      const promessa = apiFetch('/ped/inicio')
      limparToken()
      primeira.responder(respostaErro(401))

      await expect(promessa).rejects.toMatchObject({ status: 401 })
      expect(fetchFalso).toHaveBeenCalledTimes(1)
    })

    it('outros erros (ex.: 403) com o token trocado não são repetidos', async () => {
      definirToken('1|antigo')
      const primeira = respostaControlada()
      fetchFalso.mockReturnValueOnce(primeira.promessa).mockResolvedValue(respostaJson({ ok: true }))

      const promessa = apiFetch('/ped/inicio')
      definirToken('2|novo')
      primeira.responder(respostaErro(403))

      await expect(promessa).rejects.toMatchObject({ status: 403 })
      expect(fetchFalso).toHaveBeenCalledTimes(1)
    })

    it('vale também para o download de arquivos (apiFetchArquivo)', async () => {
      definirToken('1|antigo')
      const primeira = respostaControlada()
      fetchFalso
        .mockReturnValueOnce(primeira.promessa)
        .mockResolvedValueOnce(new Response(new Blob(['%PDF']), { status: 200, headers: { 'Content-Type': 'application/pdf' } }))

      const promessa = apiFetchArquivo('/ped/imagens/1/pdf', 'imagem.pdf')
      definirToken('2|novo')
      primeira.responder(respostaErro(401))

      await expect(promessa).resolves.toMatchObject({ nomeArquivo: 'imagem.pdf' })
      expect(autorizacao(fetchFalso.mock.calls[1])).toBe('Bearer 2|novo')
      expect(ouvinte).not.toHaveBeenCalled()
    })
  })
})
