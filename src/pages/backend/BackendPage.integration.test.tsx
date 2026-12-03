import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, respostaJson, simularApi } from '../../test/apiFalsa'
import { rotaInicioFalsa } from '../../test/inicioFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import { usuarioRapido } from '../../test/usuario'
// Carregado de antemão, como as demais páginas em `renderizarApp` (a rota pode carregá-la sob demanda).
import './BackendPage'
import { DOCUMENTOS_BACKEND } from './documentosBackend'

/**
 * F2.13 — Página pública /backend com a documentação trocada com o back-end (integração: rotas reais
 * + SessaoProvider + documentos reais de docs/propostas-backend).
 *
 * A rota é pública: abre sem sessão (sem redirecionar ao login e sem chamar a API) e também com sessão.
 * Não aparece no menu de abas. O aviso de `?doc` inexistente e a renderização do Markdown são testados
 * com documentos fixos em `BackendPage.test.tsx`; as rotas inexistentes fora de /backend, em
 * `src/rotas.test.tsx` e `src/rotas.integration.test.tsx`.
 */
const TITULO_PAGINA = 'Documentação para o back-end'

/** Primeiro título `# ` do documento aberto (por seletor: os documentos reais são grandes). */
const tituloDoDocumentoAberto = () => document.querySelector('article h1')?.textContent?.trim()

describe('F2.13 — Página pública /backend (integração)', () => {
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
    it('/backend abre a página sem chamar a API, lista todos os documentos reais e abre o mais recente; escolher outro troca o documento e a URL', async () => {
      const user = usuarioRapido()
      simularApi(fetchFalso, {})
      const { roteador } = renderizarApp('/backend')

      expect(await screen.findByRole('heading', { level: 1, name: TITULO_PAGINA })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Programa de Excelência em Distribuição' })).not.toBeInTheDocument()
      expect(roteador.state.location.pathname).toBe('/backend')
      await waitFor(() => expect(document.title).toBe('Back-end · PED'))

      const nav = screen.getByRole('navigation', { name: 'Documentos' })
      const links = within(nav).getAllByRole('link')
      expect(links.map((link) => link.textContent?.trim())).toEqual(DOCUMENTOS_BACKEND.map((documento) => documento.titulo))
      const [primeiro, outro] = DOCUMENTOS_BACKEND
      expect(links[0]).toHaveAttribute('aria-current', 'page')
      expect(tituloDoDocumentoAberto()).toBe(primeiro.titulo)

      await user.click(links[1])

      await waitFor(() => expect(new URLSearchParams(roteador.state.location.search).get('doc')).toBe(outro.id))
      expect(roteador.state.location.pathname).toBe('/backend')
      expect(within(screen.getByRole('navigation', { name: 'Documentos' })).getAllByRole('link')[1]).toHaveAttribute('aria-current', 'page')
      expect(tituloDoDocumentoAberto()).toBe(outro.titulo)
      expect(fetchFalso).not.toHaveBeenCalled()
    })

    it('?doc abre o documento indicado (link compartilhado)', async () => {
      simularApi(fetchFalso, {})
      const pendencias24 = DOCUMENTOS_BACKEND.find((documento) => documento.id === 'PENDENCIAS-backend-2026-11-24')
      expect(pendencias24).toBeDefined()

      renderizarApp('/backend?doc=PENDENCIAS-backend-2026-11-24')

      const nav = await screen.findByRole('navigation', { name: 'Documentos' })
      expect(within(nav).getByRole('link', { name: pendencias24!.titulo })).toHaveAttribute('aria-current', 'page')
      expect(tituloDoDocumentoAberto()).toBe(pendencias24!.titulo)
      expect(fetchFalso).not.toHaveBeenCalled()
    })
  })

  describe('com sessão', () => {
    it('admin: /backend também abre a página, sem consultas além do acesso da sessão', async () => {
      const chamadas = comTokenSalvo('admin')
      const { roteador } = renderizarApp('/backend')

      expect(await screen.findByRole('heading', { level: 1, name: TITULO_PAGINA })).toBeInTheDocument()
      // Espera a sessão terminar de restaurar, para confirmar que a página continua aberta.
      await waitFor(() => expect(chamadas.some((chamada) => chamada.caminho === '/api/ped/acesso')).toBe(true))
      expect(await screen.findByRole('heading', { level: 1, name: TITULO_PAGINA })).toBeInTheDocument()
      expect(screen.getByRole('navigation', { name: 'Documentos' })).toBeInTheDocument()
      expect(roteador.state.location.pathname).toBe('/backend')
      expect(screen.queryByRole('navigation', { name: 'Abas' })).not.toBeInTheDocument()
      expect(chamadas.filter((chamada) => chamada.caminho !== '/api/ped/acesso')).toEqual([])
    })

    it('admin (todas as abas): nenhum link do layout leva a /backend', async () => {
      comTokenSalvo('admin')
      renderizarApp('/')

      await screen.findByRole('heading', { level: 1, name: 'Início' })
      expect(within(screen.getByRole('navigation', { name: 'Abas' })).getAllByRole('link').length).toBeGreaterThan(0)
      const linksParaBackend = screen
        .queryAllByRole('link')
        .filter((link) => (link.getAttribute('href') ?? '').startsWith('/backend'))
      expect(linksParaBackend).toEqual([])
    })

    it('a página 404 continua valendo abaixo de /backend (URL preservada)', async () => {
      comTokenSalvo('admin')
      const { roteador } = renderizarApp('/backend/nao-existe')

      expect(await screen.findByRole('heading', { level: 1, name: 'Página não encontrada' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { level: 1, name: TITULO_PAGINA })).not.toBeInTheDocument()
      expect(roteador.state.location.pathname).toBe('/backend/nao-existe')
    })
  })
})
