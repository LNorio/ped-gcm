/**
 * Sessão do usuário: guarda o token de acesso usado pelo cliente HTTP (`api.ts`).
 *
 * O token fica em memória (escopo do módulo) e é persistido em `sessionStorage` para sobreviver à
 * recarga da página, mas não ao fechamento da aba (RF-04). Nunca usa `localStorage`.
 * Os acessos ao storage são protegidos: se ele estiver indisponível (modo privado, política do
 * navegador), a sessão continua funcionando só em memória.
 *
 * F2.15: junto com o token fica o momento em que ele expira (`"expira em"` do login e da renovação), usado
 * para agendar a renovação silenciosa; é guardado, restaurado e descartado junto com o token.
 */

/** Chave usada no `sessionStorage` para o token da sessão. */
export const CHAVE_TOKEN = 'ped.token'

/** Chave usada no `sessionStorage` para o momento de expiração do token (F2.15). */
export const CHAVE_EXPIRA_EM = 'ped.expiraEm'

let tokenAtual: string | null = null
let expiraEmAtual: string | null = null

function lerDoStorage(chave: string): string | null {
  try {
    return sessionStorage.getItem(chave)
  } catch {
    return null
  }
}

function gravarNoStorage(chave: string, valor: string): void {
  try {
    sessionStorage.setItem(chave, valor)
  } catch {
    // Storage indisponível: o valor permanece apenas em memória.
  }
}

function removerDoStorage(chave: string): void {
  try {
    sessionStorage.removeItem(chave)
  } catch {
    // Storage indisponível: nada a remover.
  }
}

/**
 * Devolve o token da sessão atual ou `null` quando não há usuário autenticado.
 * Com a memória vazia (recarga da página), restaura o token gravado no `sessionStorage`.
 */
export function obterToken(): string | null {
  if (tokenAtual !== null) return tokenAtual
  const salvo = lerDoStorage(CHAVE_TOKEN)
  if (salvo !== null && salvo !== '') tokenAtual = salvo
  return tokenAtual
}

/**
 * Devolve o momento de expiração do token (texto date-time com fuso, como veio da API) ou `null` quando
 * não há (sem sessão ou a API não informou). Com a memória vazia (recarga da página), restaura do
 * `sessionStorage`.
 */
export function obterExpiraEm(): string | null {
  if (expiraEmAtual !== null) return expiraEmAtual
  const salvo = lerDoStorage(CHAVE_EXPIRA_EM)
  if (salvo !== null && salvo !== '') expiraEmAtual = salvo
  return expiraEmAtual
}

/**
 * Define (ou substitui) o token da sessão atual e o seu "expira em", em memória e no `sessionStorage`.
 * Sem `expiraEm` (ausente, nulo ou vazio), o "expira em" anterior é descartado.
 */
export function definirToken(token: string, expiraEm?: string | null): void {
  tokenAtual = token
  gravarNoStorage(CHAVE_TOKEN, token)
  if (typeof expiraEm === 'string' && expiraEm !== '') {
    expiraEmAtual = expiraEm
    gravarNoStorage(CHAVE_EXPIRA_EM, expiraEm)
  } else {
    expiraEmAtual = null
    removerDoStorage(CHAVE_EXPIRA_EM)
  }
}

/**
 * Descarta o token da sessão e o seu "expira em" (memória e `sessionStorage`). Pode ser chamada mesmo sem
 * token definido.
 */
export function limparToken(): void {
  tokenAtual = null
  expiraEmAtual = null
  removerDoStorage(CHAVE_TOKEN)
  removerDoStorage(CHAVE_EXPIRA_EM)
}
