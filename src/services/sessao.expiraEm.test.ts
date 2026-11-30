import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHAVE_EXPIRA_EM, definirToken, limparToken, obterExpiraEm, obterToken } from './sessao'

/**
 * F2.15 — o momento de expiração do token ("expira em" do login e da renovação) fica guardado junto com o
 * token: em memória e no `sessionStorage` (chave "ped.expiraEm"), restaurado na recarga da página e
 * descartado junto com o token.
 */
const EXPIRA_EM = '2026-11-26T20:00:00-04:00'

describe('F2.15 — Renovação silenciosa da sessão: "expira em" na sessão', () => {
  beforeEach(() => {
    limparToken()
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('a chave do sessionStorage é "ped.expiraEm"', () => {
    expect(CHAVE_EXPIRA_EM).toBe('ped.expiraEm')
  })

  it('começa sem "expira em"', () => {
    expect(obterExpiraEm()).toBeNull()
  })

  it('definirToken(token, expiraEm) guarda os dois, em memória e no sessionStorage', () => {
    definirToken('1|abc', EXPIRA_EM)

    expect(obterToken()).toBe('1|abc')
    expect(obterExpiraEm()).toBe(EXPIRA_EM)
    expect(sessionStorage.getItem('ped.token')).toBe('1|abc')
    expect(sessionStorage.getItem('ped.expiraEm')).toBe(EXPIRA_EM)
  })

  it('nunca grava no localStorage', () => {
    const gravarLocal = vi.spyOn(Storage.prototype, 'setItem')

    definirToken('1|abc', EXPIRA_EM)

    for (const chamada of gravarLocal.mock.contexts) expect(chamada).not.toBe(localStorage)
    expect(localStorage.getItem('ped.expiraEm')).toBeNull()
  })

  it('definirToken só com o token (sem "expira em") deixa "expira em" nulo', () => {
    definirToken('1|abc', EXPIRA_EM)
    definirToken('2|def')

    expect(obterToken()).toBe('2|def')
    expect(obterExpiraEm()).toBeNull()
    expect(sessionStorage.getItem('ped.expiraEm')).toBeNull()
  })

  it('definirToken com "expira em" nulo deixa "expira em" nulo', () => {
    definirToken('1|abc', EXPIRA_EM)
    definirToken('2|def', null)

    expect(obterExpiraEm()).toBeNull()
    expect(sessionStorage.getItem('ped.expiraEm')).toBeNull()
  })

  it('substitui o token e o "expira em" na renovação', () => {
    definirToken('1|abc', '2026-11-26T08:00:00-04:00')
    definirToken('2|def', EXPIRA_EM)

    expect(obterToken()).toBe('2|def')
    expect(obterExpiraEm()).toBe(EXPIRA_EM)
  })

  it('restaura o "expira em" do sessionStorage com a memória vazia (recarga da página)', () => {
    sessionStorage.setItem('ped.token', '1|abc')
    sessionStorage.setItem('ped.expiraEm', EXPIRA_EM)

    expect(obterToken()).toBe('1|abc')
    expect(obterExpiraEm()).toBe(EXPIRA_EM)
  })

  it('limparToken descarta também o "expira em" (memória e sessionStorage)', () => {
    definirToken('1|abc', EXPIRA_EM)

    limparToken()

    expect(obterExpiraEm()).toBeNull()
    expect(sessionStorage.getItem('ped.expiraEm')).toBeNull()
    expect(sessionStorage.getItem('ped.token')).toBeNull()
  })

  it('com o sessionStorage indisponível, o "expira em" continua em memória', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('indisponível')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('indisponível')
    })

    expect(() => definirToken('1|abc', EXPIRA_EM)).not.toThrow()
    expect(obterExpiraEm()).toBe(EXPIRA_EM)
  })
})
