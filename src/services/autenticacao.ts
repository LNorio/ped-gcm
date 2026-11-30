/**
 * Serviço de autenticação (RF-03, RF-04, INT-01).
 *
 * - `entrar`: valida usuário e senha em `POST /valida-usuario` e guarda o token na sessão.
 * - `obterAcesso`: lê o acesso do usuário logado em `GET /ped/acesso` (perfil, tipos, filiais).
 * - `renovarToken` (F2.15): renovação silenciosa em `POST /renovar-token`, trocando o token da sessão.
 * - `logout` (F2.15): revoga o token no back-end em `POST /logout`, sem nunca falhar.
 *
 * A senha é usada apenas no corpo da requisição de login; nunca é armazenada nem registrada em log.
 */

import { type AcessoApi, paraAcesso } from './adaptadores'
import { ApiError, MENSAGEM_RESPOSTA_INVALIDA, apiFetch } from './api'
import { definirToken, obterToken } from './sessao'
import type { Acesso } from '../types/dominio'

/** Campo da API com o momento de expiração do token (date-time com fuso, nullable). */
const CAMPO_EXPIRA_EM = 'expira em'

interface RespostaLogin {
  token?: unknown
  [CAMPO_EXPIRA_EM]?: unknown
}

interface RespostaRenovacao extends RespostaLogin {
  renovado?: unknown
}

/** Resultado de `renovarToken`: se o token foi trocado e o "expira em" vigente (`null` se a API não informou). */
export interface ResultadoRenovacao {
  renovado: boolean
  expiraEm: string | null
}

function lerExpiraEm(resposta: RespostaLogin | undefined): string | null {
  const valor = resposta?.[CAMPO_EXPIRA_EM]
  return typeof valor === 'string' && valor.trim() !== '' ? valor : null
}

/**
 * Autentica o usuário e guarda o token devolvido na sessão (memória e `sessionStorage`).
 * Rejeita com `ApiError` em credenciais inválidas (401), falha de rede (status 0) ou resposta sem
 * o campo `token`; nesses casos nenhum token é guardado.
 * Limite de tentativas excedido (429): rejeita com o `ApiError` 429, cujo `tentarNovamenteEm` traz os
 * segundos de espera informados pela API. A chamada nunca é repetida sozinha (cada reenvio conta como
 * tentativa no back-end).
 */
export async function entrar(usuario: string, senha: string): Promise<string> {
  const resposta = await apiFetch<RespostaLogin | undefined>('/valida-usuario', {
    method: 'POST',
    body: { usuario, senha },
  })

  const token = resposta?.token
  if (typeof token !== 'string' || token === '') {
    throw new ApiError(200, MENSAGEM_RESPOSTA_INVALIDA, resposta)
  }

  definirToken(token, lerExpiraEm(resposta))
  return token
}

/**
 * Renova o token da sessão (F2.15) com `POST /renovar-token`, sem corpo e com o token atual.
 * - `renovado: true`: guarda o token novo e o seu "expira em" (o anterior foi revogado no back-end);
 * - `renovado: false`: mantém o token e guarda o "expira em" devolvido.
 * Só altera a sessão se o token ainda for o usado na chamada (ex.: o usuário não saiu nesse meio-tempo).
 * Rejeita com `ApiError`: 401 (limite absoluto de 72 h, sem disparar `EVENTO_SESSAO_EXPIRADA` e sem limpar o
 * token), 403, 429 (`tentarNovamenteEm`), rede (status 0) ou resposta inválida; nesses casos nada muda.
 */
export async function renovarToken(): Promise<ResultadoRenovacao> {
  const tokenUsado = obterToken()
  const resposta = await apiFetch<RespostaRenovacao | undefined>('/renovar-token', {
    method: 'POST',
    notificarSessaoExpirada: false,
  })

  if (!resposta || typeof resposta !== 'object' || typeof resposta.renovado !== 'boolean') {
    throw new ApiError(200, MENSAGEM_RESPOSTA_INVALIDA, resposta)
  }

  const expiraEm = lerExpiraEm(resposta)

  if (resposta.renovado) {
    const token = resposta.token
    if (typeof token !== 'string' || token === '') {
      throw new ApiError(200, MENSAGEM_RESPOSTA_INVALIDA, resposta)
    }
    if (tokenUsado !== null && obterToken() === tokenUsado) definirToken(token, expiraEm)
    return { renovado: true, expiraEm }
  }

  if (tokenUsado !== null && obterToken() === tokenUsado) definirToken(tokenUsado, expiraEm)
  return { renovado: false, expiraEm }
}

/**
 * Revoga no back-end (F2.15, `POST /logout` sem corpo) o token da sessão no momento da chamada — o token é
 * lido de forma síncrona, então a sessão pode ser limpa logo em seguida. Nunca rejeita: falhas (401, 5xx,
 * rede) são ignoradas e não disparam `EVENTO_SESSAO_EXPIRADA`. Sem token, não chama a API.
 */
export async function logout(): Promise<void> {
  if (!obterToken()) return
  try {
    await apiFetch<unknown>('/logout', { method: 'POST', notificarSessaoExpirada: false })
  } catch {
    // O token já foi descartado no front; a revogação no back-end é só uma garantia a mais.
  }
}

/**
 * Obtém o acesso do usuário da sessão atual, já convertido para o tipo do domínio.
 * Usuário sem acesso ao PED volta com `perfil === null` (não é erro). Token recusado rejeita com
 * `ApiError` 401 e o cliente HTTP dispara `EVENTO_SESSAO_EXPIRADA`.
 */
export async function obterAcesso(): Promise<Acesso> {
  const resposta = await apiFetch<AcessoApi | undefined>('/ped/acesso')
  if (!resposta || typeof resposta !== 'object') {
    throw new ApiError(200, MENSAGEM_RESPOSTA_INVALIDA, resposta)
  }
  return paraAcesso(resposta)
}
