import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { respostaErro, respostaJson, simularApi } from '../test/apiFalsa'
import { ApiError, EVENTO_SESSAO_EXPIRADA, MENSAGEM_ACESSO_RESTRITO, apiFetch, apiFetchArquivo, mensagemDeErro } from './api'
import { definirToken, limparToken, obterToken } from './sessao'

/** Mensagem do back-end (D-5, Swagger de produção 2026-11-30d) para recurso de dashboard por filiais pedido por quem não é admin. */
const MENSAGEM_API = 'acesso restrito ao administrador'

/**
 * F7.17 — Dashboards por filiais restritos ao administrador (D-5): tradução central da mensagem do `403`.
 *
 * O cliente HTTP (`api.ts`) traduz a mensagem `"acesso restrito ao administrador"` do back-end para
 * `MENSAGEM_ACESSO_RESTRITO` = "Acesso restrito ao administrador" em toda `ApiError` (vale para `apiFetch` e
 * `apiFetchArquivo`), para todas as telas mostrarem o mesmo texto: prévia, PDF/ZIP da prévia, encerramento,
 * detalhe/PDF da imagem, ZIP com `dashboard=<id>` e o `PUT` do dashboard. O `403` não encerra a sessão (não
 * dispara `EVENTO_SESSAO_EXPIRADA` nem limpa o token). As demais mensagens seguem como vieram.
 */
describe('F7.17 — Cliente HTTP: 403 "acesso restrito ao administrador"', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>
  const ouvinteExpirada = vi.fn()

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    ouvinteExpirada.mockReset()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, ouvinteExpirada)
  })

  afterEach(() => {
    window.removeEventListener(EVENTO_SESSAO_EXPIRADA, ouvinteExpirada)
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  async function capturar(promessa: Promise<unknown>): Promise<ApiError> {
    try {
      await promessa
    } catch (erro) {
      if (erro instanceof ApiError) return erro
      throw erro
    }
    throw new Error('A chamada deveria ter falhado')
  }

  it('MENSAGEM_ACESSO_RESTRITO é "Acesso restrito ao administrador"', () => {
    expect(MENSAGEM_ACESSO_RESTRITO).toBe('Acesso restrito ao administrador')
  })

  it('apiFetch: o 403 vira ApiError(403, "Acesso restrito ao administrador") e mensagemDeErro devolve o mesmo texto', async () => {
    simularApi(fetchFalso, { 'GET /api/ped/fechamentos/12/previa': () => respostaErro(403, MENSAGEM_API) })

    const erro = await capturar(apiFetch('/ped/fechamentos/12/previa'))

    expect(erro.status).toBe(403)
    expect(erro.mensagem).toBe('Acesso restrito ao administrador')
    expect(mensagemDeErro(erro)).toBe('Acesso restrito ao administrador')
  })

  it('apiFetchArquivo (PDF da imagem): mesma tradução', async () => {
    simularApi(fetchFalso, { 'GET /api/ped/imagens/7/pdf': () => respostaErro(403, MENSAGEM_API) })

    const erro = await capturar(apiFetchArquivo('/ped/imagens/7/pdf', 'imagem.pdf'))

    expect(erro.status).toBe(403)
    expect(erro.mensagem).toBe('Acesso restrito ao administrador')
  })

  it('POST e PUT (encerramento e edição do dashboard): mesma tradução', async () => {
    simularApi(fetchFalso, {
      'POST /api/ped/fechamentos/12/encerrar': () => respostaErro(403, MENSAGEM_API),
      'PUT /api/ped/dashboards/12': () => respostaErro(403, MENSAGEM_API),
    })

    expect((await capturar(apiFetch('/ped/fechamentos/12/encerrar', { method: 'POST' }))).mensagem).toBe(MENSAGEM_ACESSO_RESTRITO)
    expect((await capturar(apiFetch('/ped/dashboards/12', { method: 'PUT', body: { nome: 'x' } }))).mensagem).toBe(
      MENSAGEM_ACESSO_RESTRITO,
    )
  })

  it('o 403 não encerra a sessão: não dispara "sessao-expirada" e mantém o token', async () => {
    simularApi(fetchFalso, { 'GET /api/ped/imagens/7': () => respostaErro(403, MENSAGEM_API) })

    await capturar(apiFetch('/ped/imagens/7'))

    expect(ouvinteExpirada).not.toHaveBeenCalled()
    expect(obterToken()).toBe('token-123')
  })

  it('os dados originais do erro continuam disponíveis em `dados`', async () => {
    simularApi(fetchFalso, { 'GET /api/ped/imagens/7': () => respostaErro(403, MENSAGEM_API) })

    const erro = await capturar(apiFetch('/ped/imagens/7'))

    expect(erro.dados).toEqual({ mensagem: MENSAGEM_API })
  })

  it('outras mensagens de 403 não são traduzidas (ex.: "perfil sem permissao para esta acao no PED")', async () => {
    simularApi(fetchFalso, {
      'GET /api/ped/dashboards': () => respostaErro(403, 'perfil sem permissao para esta acao no PED'),
    })

    const erro = await capturar(apiFetch('/ped/dashboards'))

    expect(erro.mensagem).toBe('perfil sem permissao para esta acao no PED')
  })

  it('403 sem mensagem continua com a mensagem padrão do status', async () => {
    simularApi(fetchFalso, { 'GET /api/ped/dashboards': () => respostaErro(403) })

    expect((await capturar(apiFetch('/ped/dashboards'))).mensagem).toBe('Você não tem permissão para esta ação.')
  })

  it('respostas 2xx não são afetadas', async () => {
    simularApi(fetchFalso, { 'GET /api/ped/dashboards': () => respostaJson({ mensagem: MENSAGEM_API }) })

    await expect(apiFetch('/ped/dashboards')).resolves.toEqual({ mensagem: MENSAGEM_API })
  })
})
