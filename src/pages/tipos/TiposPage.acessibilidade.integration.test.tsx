import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, respostaErro, respostaJson, simularApi } from '../../test/apiFalsa'
import { escolherAcao } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'
import {
  TIPO_LOGISTICA_API,
  colaboradoresApi,
  gruposApi,
  rotuloAcoesTipo,
  tiposApi,
  type TipoApontamentoApiFalso,
} from '../../test/tiposFalsos'
import { colar, type Usuario, usuarioRapido } from '../../test/usuario'

/**
 * Acessibilidade da tela /tipos com a aplicação completa (só a rede simulada). Reúne, num arquivo só, os
 * fluxos de integração de três revisões de acessibilidade (RNF-05):
 *
 * - F12.7 (M1) — os diálogos "Novo tipo de apontamento" e "Excluir tipo" ficam em portal no `document.body`
 *   e, enquanto abertos, o restante da página (layout, menu, `<main>`) fica `inert`; ao fechar (Cancelar ou
 *   Esc), o `inert` sai e o foco volta ao elemento que abriu (ou a um destino estável, nunca o `<body>`).
 * - F12.8 (M10) — enviar o cadastro com erros leva o foco ao primeiro campo inválido, com a mensagem
 *   chegando ao leitor e no máximo um `role="alert"`; (M8) as notificações "Tipo cadastrado." e "Tipo
 *   excluído." aparecem numa região `role="status"` que já existia antes da ação.
 * - F12.1 (M3) — depois de excluir uma linha pelo menu de ações (o gatilho some), o foco fica no `<h1>`
 *   "Tipos" ou no `<main>`, nunca no `<body>`.
 *
 * As regras de cada componente (Dialogo, Notificacao, FormularioTipo) estão nos testes unitários deles.
 */
const TITULO = 'Novo tipo de apontamento'
const MSG_NOME = 'Informe o nome do tipo.'
const MSG_VINCULO = 'Vincule ao menos um grupo ou usuário.'

function descricaoDe(elemento: Element): string {
  return (elemento.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
}

/** A mensagem chega ao leitor: na descrição do controle focado ou como o único alerta da tela. */
function mensagemChegaAoLeitor(mensagem: string): boolean {
  const focado = document.activeElement
  if (focado && descricaoDe(focado).includes(mensagem)) return true
  const alertas = screen.queryAllByRole('alert')
  return alertas.length === 1 && (alertas[0].textContent ?? '').includes(mensagem)
}

const principal = () => document.querySelector('main') as HTMLElement
const estaInerte = (elemento: HTMLElement) => elemento.closest('[inert]') !== null
/** Regiões de status presentes agora (inclusive as de conteúdo `inert` atrás de um diálogo). */
const regioesDeStatus = () => screen.queryAllByRole('status', { hidden: true })

describe('F12.1, F12.7 e F12.8 — Acessibilidade da tela /tipos: diálogos com inert, validação, notificações e foco (integração)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    let lista: TipoApontamentoApiFalso[] = tiposApi()
    simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })),
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      'GET /api/ped/grupos': () => respostaJson(gruposApi()),
      'GET /api/ped/vinculos': (_init, url) =>
        url.searchParams.get('tipo') === 'colaboradores' ? respostaJson(colaboradoresApi()) : respostaErro(400, 'tipo inválido'),
      'POST /api/ped/tipos-apontamento': (init) => {
        const corpo = JSON.parse(String(init?.body)) as { nome: string; grupos: number[]; usuarios: number[] }
        const nomesGrupos = new Map(gruposApi().map((grupo) => [grupo.id, grupo.nome]))
        lista = [
          ...lista,
          {
            id: 10,
            nome: corpo.nome,
            origem: 'Personalizado',
            'quantidade usuarios': 1,
            'quantidade apontamentos': 0,
            grupos: corpo.grupos.map((id) => ({ id, nome: nomesGrupos.get(id) ?? '' })),
            usuarios: [],
          },
        ]
        return respostaJson({ mensagem: 'tipo cadastrado' }, 201)
      },
      [`DELETE /api/ped/tipos-apontamento/${TIPO_LOGISTICA_API.id}`]: () => {
        lista = lista.filter((tipo) => tipo.id !== TIPO_LOGISTICA_API.id)
        return new Response(null, { status: 204 })
      },
    })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  async function abrirTipos() {
    const utils = renderizarApp('/tipos')
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
    await screen.findByRole('cell', { name: 'Logística' })
    return utils
  }

  async function abrirCadastro(user: Usuario) {
    await user.click(screen.getByRole('button', { name: 'Novo tipo' }))
    const dialogo = screen.getByRole('dialog', { name: TITULO })
    await within(dialogo).findByRole('button', { name: 'Selecionar grupo' })
    await waitFor(() => expect(within(dialogo).queryByText('Carregando grupos e usuários…')).not.toBeInTheDocument())
    return dialogo
  }

  it('F12.7 — "Novo tipo": diálogo em portal, página inert enquanto aberto; Cancelar e Esc tiram o inert e devolvem o foco a "Novo tipo"', async () => {
    const user = usuarioRapido()
    const { container } = await abrirTipos()

    let dialogo = await abrirCadastro(user)
    expect(container).not.toContainElement(dialogo)
    expect(document.body).toContainElement(dialogo)
    expect(principal()).not.toBeNull()
    expect(estaInerte(principal())).toBe(true)
    expect(estaInerte(screen.getByRole('button', { name: 'Novo tipo' }))).toBe(true)
    expect(estaInerte(dialogo)).toBe(false)
    expect(estaInerte(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }))).toBe(false)

    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Novo tipo' })).toHaveFocus()

    dialogo = await abrirCadastro(user)
    expect(estaInerte(principal())).toBe(true)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Novo tipo' })).toHaveFocus()
  })

  it('F12.8 — cadastro: erros levam o foco ao primeiro campo inválido (um alerta no máximo, sem POST); o sucesso é anunciado na região de status que já existia', async () => {
    const user = usuarioRapido()
    await abrirTipos()
    const regioesAntes = regioesDeStatus()
    const dialogo = await abrirCadastro(user)
    const nome = within(dialogo).getByRole('textbox', { name: 'Nome do tipo' })

    await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))
    expect(nome).toHaveFocus()
    expect(mensagemChegaAoLeitor(MSG_NOME)).toBe(true)
    expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)
    expect(within(dialogo).getByText(MSG_VINCULO)).toBeInTheDocument()
    expect(fetchFalso.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'POST')).toBe(false)

    await colar(user, nome, 'Compras')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))
    expect(within(dialogo).getByRole('button', { name: 'Selecionar grupo' })).toHaveFocus()
    expect(mensagemChegaAoLeitor(MSG_VINCULO)).toBe(true)
    expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)

    const grupos = within(dialogo).getByRole('group', { name: 'Grupos vinculados' })
    if (within(grupos).queryByRole('listbox') === null) await user.click(within(grupos).getByRole('button', { name: 'Selecionar grupo' }))
    await user.click(within(grupos).getByRole('option', { name: (rotulo) => rotulo.startsWith('DEF_OPERADOR DE CAIXA') }))
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))

    const texto = await screen.findByText('Tipo cadastrado.')
    const regiao = texto.closest<HTMLElement>('[role="status"]')
    expect(regiao).not.toBeNull()
    expect(regioesAntes).toContain(regiao)
  })

  it('"Excluir tipo": página inert enquanto aberto (F12.7); ao excluir, "Tipo excluído." na região de status que já existia (F12.8) e foco no <h1> ou no <main> (F12.1)', async () => {
    const user = usuarioRapido()
    await abrirTipos()
    const regioesAntes = regioesDeStatus()

    await escolherAcao(user, rotuloAcoesTipo('Logística'), 'Excluir')
    let dialogo = screen.getByRole('dialog', { name: 'Excluir tipo' })
    expect(estaInerte(principal())).toBe(true)
    expect(estaInerte(dialogo)).toBe(false)

    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(document.querySelector('[inert]')).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
    expect(screen.getByRole('cell', { name: 'Logística' })).toBeInTheDocument()

    await escolherAcao(user, rotuloAcoesTipo('Logística'), 'Excluir')
    dialogo = screen.getByRole('dialog', { name: 'Excluir tipo' })
    await user.click(within(dialogo).getByRole('button', { name: 'Excluir' }))

    const texto = await screen.findByText('Tipo excluído.')
    const regiao = texto.closest<HTMLElement>('[role="status"]')
    expect(regiao).not.toBeNull()
    expect(regioesAntes).toContain(regiao)

    await waitFor(() => expect(screen.queryByRole('cell', { name: 'Logística' })).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: rotuloAcoesTipo('Logística') })).not.toBeInTheDocument()
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
    expect([screen.getByRole('heading', { level: 1, name: 'Tipos' }), screen.getByRole('main')]).toContain(document.activeElement)
  })
})
