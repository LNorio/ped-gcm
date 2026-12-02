import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, respostaErro, respostaJson, simularApi } from '../../test/apiFalsa'
import { escolherAcao } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'
import { colaboradoresApi, gruposApi, rotuloAcoesTipo, tiposApi } from '../../test/tiposFalsos'
import { type Usuario, usuarioRapido } from '../../test/usuario'

/**
 * F12.7 (RNF-05; M1 da revisão da F12.1) — integração: na tela /tipos (aplicação completa), os diálogos
 * "Novo tipo de apontamento" e "Excluir tipo" ficam em portal no `document.body` e, enquanto abertos, o
 * restante da página (layout, menu, `<main>` com a tabela) fica `inert`. Ao fechar, o `inert` sai e o
 * foco volta ao elemento que abriu o diálogo (ou a um destino estável, nunca o `<body>`).
 */
describe('F12.7 — Diálogos da tela /tipos em portal com inert no restante da página (integração)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })),
      'GET /api/ped/tipos-apontamento': () => respostaJson(tiposApi()),
      'GET /api/ped/grupos': () => respostaJson(gruposApi()),
      'GET /api/ped/vinculos': (_init, url) =>
        url.searchParams.get('tipo') === 'colaboradores' ? respostaJson(colaboradoresApi()) : respostaErro(400, 'tipo inválido'),
    })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  const principal = () => document.querySelector('main') as HTMLElement
  const estaInerte = (elemento: HTMLElement) => elemento.closest('[inert]') !== null

  async function abrirTipos() {
    const utils = renderizarApp('/tipos')
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
    await screen.findByRole('cell', { name: 'Logística' })
    return utils
  }

  async function abrirCadastro(user: Usuario) {
    await user.click(screen.getByRole('button', { name: 'Novo tipo' }))
    const dialogo = screen.getByRole('dialog', { name: 'Novo tipo de apontamento' })
    await within(dialogo).findByRole('button', { name: 'Selecionar grupo' })
    return dialogo
  }

  it('"Novo tipo": o diálogo fica fora do contêiner da aplicação e, aberto, o <main> e o menu ficam inert', async () => {
    const user = usuarioRapido()
    const { container } = await abrirTipos()

    const dialogo = await abrirCadastro(user)

    expect(container).not.toContainElement(dialogo)
    expect(document.body).toContainElement(dialogo)
    expect(principal()).not.toBeNull()
    expect(estaInerte(principal())).toBe(true)
    expect(estaInerte(screen.getByRole('button', { name: 'Novo tipo' }))).toBe(true)
    expect(estaInerte(dialogo)).toBe(false)
    expect(estaInerte(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }))).toBe(false)
  })

  it('"Novo tipo" → Cancelar: o inert sai da página e o foco volta ao botão "Novo tipo"', async () => {
    const user = usuarioRapido()
    await abrirTipos()
    const dialogo = await abrirCadastro(user)

    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Novo tipo' })).toHaveFocus()
  })

  it('"Novo tipo" → Esc: o inert sai da página e o foco volta ao botão "Novo tipo"', async () => {
    const user = usuarioRapido()
    await abrirTipos()
    await abrirCadastro(user)

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Novo tipo' })).toHaveFocus()
  })

  it('"Excluir tipo" (menu de ações): aberto, a página fica inert; ao cancelar, o inert sai e o foco não fica no <body>', async () => {
    const user = usuarioRapido()
    await abrirTipos()

    await escolherAcao(user, rotuloAcoesTipo('Logística'), 'Excluir')
    const dialogo = screen.getByRole('dialog', { name: 'Excluir tipo' })
    expect(estaInerte(principal())).toBe(true)
    expect(estaInerte(dialogo)).toBe(false)

    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(document.querySelector('[inert]')).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
    expect(screen.getByRole('cell', { name: 'Logística' })).toBeInTheDocument()
  })
})
