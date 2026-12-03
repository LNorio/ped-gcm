import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, respostaJson, simularApi } from '../../test/apiFalsa'
import { rotaInicioFalsa } from '../../test/inicioFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import { usuarioRapido } from '../../test/usuario'
// Carregado de antemão, como as demais páginas em `renderizarApp` (a rota carrega a página sob demanda).
import './ResumoPage'

/**
 * F2.14 — Página pública /resumo com o diário de implementação e a documentação do projeto
 * (integração: rotas reais + SessaoProvider).
 *
 * A rota é pública, como o /backend (F2.13): abre sem sessão (sem redirecionar ao login e sem chamar a
 * API) e também com sessão; fica fora do layout principal e do menu de abas.
 *
 * Os documentos são substituídos por textos curtos: o docs/documentacao.md real tem centenas de KB, cresce
 * a cada fechamento do dia e levava mais de 10 s para renderizar no jsdom em cada teste. A renderização
 * do Markdown (links, âncoras, HTML cru) é testada com textos fixos em `ResumoPage.test.tsx`, e o
 * conteúdo real (texto sem alteração, títulos e destino de cada âncora do índice) em
 * `documentosResumo.test.ts`.
 */
vi.mock('./documentosResumo', () => ({
  DOCUMENTOS_RESUMO: {
    diario: '# Diário de Implementação — PED\n\nTexto curto do diário.\n',
    documentacao: '# Documentação — PED\n\nTexto curto da documentação.\n',
  },
}))

const TITULO_PAGINA = 'Resumo do projeto'
const ABA_DIARIO = 'Diário de implementação'
const ABA_DOCUMENTACAO = 'Documentação'
const TITULO_DIARIO = 'Diário de Implementação — PED'
const TITULO_DOCUMENTACAO = 'Documentação — PED'

const listaDeAbas = () => screen.getByRole('tablist', { name: 'Documentos do projeto' })
const aba = (nome: string) => within(listaDeAbas()).getByRole('tab', { name: nome })
const abaDaUrl = (roteador: ReturnType<typeof renderizarApp>['roteador']) =>
  new URLSearchParams(roteador.state.location.search).get('aba')

describe('F2.14 — Página pública /resumo (integração)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    document.title = 'PED - Sistema de Cadastro'
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function comTokenSalvo(perfil: 'admin' | 'validador' | 'preenchedor') {
    sessionStorage.setItem('ped.token', 'token-salvo')
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () =>
        respostaJson(acessoApi({ perfil, 'todas as filiais': perfil !== 'preenchedor', filiais: FILIAIS_API })),
      'GET /api/ped/inicio': rotaInicioFalsa(perfil),
    })
  }

  describe('sem sessão', () => {
    it('/resumo abre no diário, fora do layout e sem chamar a API; trocar para "Documentação" leva ?aba=documentacao à URL', async () => {
      const user = usuarioRapido()
      simularApi(fetchFalso, {})
      const { roteador } = renderizarApp('/resumo')

      expect(await screen.findByRole('heading', { level: 1, name: TITULO_PAGINA })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Programa de Excelência em Distribuição' })).not.toBeInTheDocument()
      expect(screen.queryByRole('navigation', { name: 'Abas' })).not.toBeInTheDocument()
      expect(roteador.state.location.pathname).toBe('/resumo')
      await waitFor(() => expect(document.title).toBe('Resumo · PED'))
      expect(aba(ABA_DIARIO)).toHaveAttribute('aria-selected', 'true')
      expect(within(screen.getByRole('tabpanel', { name: ABA_DIARIO })).getByRole('heading', { name: TITULO_DIARIO })).toBeInTheDocument()

      await user.click(aba(ABA_DOCUMENTACAO))

      const painel = screen.getByRole('tabpanel', { name: ABA_DOCUMENTACAO })
      expect(within(painel).getByRole('heading', { name: TITULO_DOCUMENTACAO })).toBeInTheDocument()
      expect(roteador.state.location.pathname).toBe('/resumo')
      expect(abaDaUrl(roteador)).toBe('documentacao')
      expect(fetchFalso).not.toHaveBeenCalled()
    })

    it.each([
      ['/resumo?aba=documentacao', ABA_DOCUMENTACAO, TITULO_DOCUMENTACAO],
      ['/resumo?aba=nao-existe', ABA_DIARIO, TITULO_DIARIO],
    ])('%s (link compartilhado) abre a aba "%s"', async (caminho, nomeAba, titulo) => {
      simularApi(fetchFalso, {})
      renderizarApp(caminho)

      const painel = await screen.findByRole('tabpanel', { name: nomeAba })
      expect(aba(nomeAba)).toHaveAttribute('aria-selected', 'true')
      expect(within(painel).getByRole('heading', { name: titulo })).toBeInTheDocument()
    })
  })

  describe('com sessão', () => {
    it('admin: /resumo também abre a página, sem consultas além do acesso da sessão', async () => {
      const chamadas = comTokenSalvo('admin')
      const { roteador } = renderizarApp('/resumo')

      expect(await screen.findByRole('heading', { level: 1, name: TITULO_PAGINA })).toBeInTheDocument()
      // Espera a sessão terminar de restaurar, para confirmar que a página continua aberta.
      await waitFor(() => expect(chamadas.some((chamada) => chamada.caminho === '/api/ped/acesso')).toBe(true))
      expect(await screen.findByRole('heading', { level: 1, name: TITULO_PAGINA })).toBeInTheDocument()
      expect(screen.getByRole('tablist', { name: 'Documentos do projeto' })).toBeInTheDocument()
      expect(roteador.state.location.pathname).toBe('/resumo')
      expect(screen.queryByRole('navigation', { name: 'Abas' })).not.toBeInTheDocument()
      expect(chamadas.filter((chamada) => chamada.caminho !== '/api/ped/acesso')).toEqual([])
    })

    it('admin (todas as abas): nenhum link do layout leva a /resumo', async () => {
      comTokenSalvo('admin')
      renderizarApp('/')

      await screen.findByRole('heading', { level: 1, name: 'Início' })
      expect(within(screen.getByRole('navigation', { name: 'Abas' })).getAllByRole('link').length).toBeGreaterThan(0)
      const linksParaResumo = screen
        .queryAllByRole('link')
        .filter((link) => (link.getAttribute('href') ?? '').startsWith('/resumo'))
      expect(linksParaResumo).toEqual([])
    })

    it('/resumo/x cai na página 404 (URL preservada)', async () => {
      comTokenSalvo('admin')
      const { roteador } = renderizarApp('/resumo/x')

      expect(await screen.findByRole('heading', { level: 1, name: 'Página não encontrada' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { level: 1, name: TITULO_PAGINA })).not.toBeInTheDocument()
      expect(roteador.state.location.pathname).toBe('/resumo/x')
    })
  })
})
