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
import { type Usuario, usuarioRapido } from '../../test/usuario'

/**
 * F12.8 (RNF-05, RNF-08; M8 e M10 da revisão de acessibilidade da F12.1) — integração na tela /tipos
 * (aplicação completa, só a rede simulada):
 * - M10: enviar o cadastro com erros leva o foco ao primeiro campo inválido, com a mensagem chegando ao
 *   leitor, e sem mais de um `role="alert"` na tela;
 * - M8: a notificação de sucesso ("Tipo cadastrado.", "Tipo excluído.") aparece numa região
 *   `role="status"` que **já existia** na página antes da ação, para o leitor de tela anunciá-la.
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

function mensagemChegaAoLeitor(mensagem: string): boolean {
  const focado = document.activeElement
  if (focado && descricaoDe(focado).includes(mensagem)) return true
  const alertas = screen.queryAllByRole('alert')
  return alertas.length === 1 && (alertas[0].textContent ?? '').includes(mensagem)
}

describe('F12.8 — Anúncios e validação acessíveis na tela /tipos (integração)', () => {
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
    renderizarApp('/tipos')
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
    await screen.findByRole('cell', { name: 'Logística' })
  }

  async function abrirCadastro(user: Usuario) {
    await user.click(screen.getByRole('button', { name: 'Novo tipo' }))
    const dialogo = screen.getByRole('dialog', { name: TITULO })
    await within(dialogo).findByRole('button', { name: 'Selecionar grupo' })
    await waitFor(() => expect(within(dialogo).queryByText('Carregando grupos e usuários...')).not.toBeInTheDocument())
    return dialogo
  }

  /** Regiões de status presentes agora (inclusive as de conteúdo `inert`/oculto atrás de um diálogo). */
  const regioesDeStatus = () => screen.queryAllByRole('status', { hidden: true })

  describe('M10 — envio do cadastro com erros', () => {
    it('"Salvar tipo" vazio: foco em "Nome do tipo", mensagem chegando ao leitor e no máximo um alerta; sem POST', async () => {
      const user = usuarioRapido()
      await abrirTipos()
      const dialogo = await abrirCadastro(user)

      await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))

      expect(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' })).toHaveFocus()
      expect(mensagemChegaAoLeitor(MSG_NOME)).toBe(true)
      expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)
      expect(within(dialogo).getByText(MSG_VINCULO)).toBeInTheDocument()
      expect(fetchFalso.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'POST')).toBe(false)
    })

    it('com o nome preenchido e sem vínculo: foco em "Selecionar grupo", com a mensagem do vínculo chegando ao leitor', async () => {
      const user = usuarioRapido()
      await abrirTipos()
      const dialogo = await abrirCadastro(user)

      await user.type(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }), 'Compras')
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))

      expect(within(dialogo).getByRole('button', { name: 'Selecionar grupo' })).toHaveFocus()
      expect(mensagemChegaAoLeitor(MSG_VINCULO)).toBe(true)
      expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)
    })
  })

  describe('M8 — notificação numa região de status que já existia', () => {
    it('"Tipo cadastrado." aparece numa região role="status" presente antes do envio', async () => {
      const user = usuarioRapido()
      await abrirTipos()
      const regioesAntes = regioesDeStatus()
      const dialogo = await abrirCadastro(user)

      await user.type(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }), 'Compras')
      const grupos = within(dialogo).getByRole('group', { name: 'Grupos vinculados' })
      await user.click(within(grupos).getByRole('button', { name: 'Selecionar grupo' }))
      await user.click(within(grupos).getByRole('option', { name: (nome) => nome.startsWith('DEF_OPERADOR DE CAIXA') }))
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))

      const texto = await screen.findByText('Tipo cadastrado.')
      const regiao = texto.closest<HTMLElement>('[role="status"]')
      expect(regiao).not.toBeNull()
      expect(regioesAntes).toContain(regiao)
    })

    it('"Tipo excluído." aparece numa região role="status" presente antes da exclusão', async () => {
      const user = usuarioRapido()
      await abrirTipos()
      const regioesAntes = regioesDeStatus()

      await escolherAcao(user, rotuloAcoesTipo('Logística'), 'Excluir')
      const dialogo = screen.getByRole('dialog', { name: 'Excluir tipo' })
      await user.click(within(dialogo).getByRole('button', { name: 'Excluir' }))

      const texto = await screen.findByText('Tipo excluído.')
      const regiao = texto.closest<HTMLElement>('[role="status"]')
      expect(regiao).not.toBeNull()
      expect(regioesAntes).toContain(regiao)
    })
  })
})
