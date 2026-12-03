import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { definirToken, limparToken } from '../services/sessao'
import { respostaJson, simularApi } from '../test/apiFalsa'
import { CHAVE_ROTA_ALERTAS_MENU, alertasMenuAdminApi } from '../test/alertasMenuFalsos'
import { ProvedorSessaoFalso } from '../test/ProvedorSessaoFalso'
import { FILIAIS, acessoFalso } from '../test/sessaoFalsa'
import { usuarioRapido } from '../test/usuario'
import { LayoutPrincipal } from './LayoutPrincipal'

/**
 * F12.1 (RNF-05, revisão de acessibilidade de 24/11/2026) — `LayoutPrincipal`:
 *
 * M4 — link "Pular para o conteúdo": primeiro elemento focável da página (antes do cabeçalho), com
 * `href="#conteudo"`; o `<main>` tem `id="conteudo"` e `tabIndex={-1}`; ativar o link (clique ou Enter)
 * leva o foco ao `<main>`.
 *
 * M5 — título do documento por rota: "{Aba} · PED" (ex.: "Início · PED", "Tipos · PED", "Dados Externos ·
 * PED"), pelo rótulo da aba (`ROTULOS_ABA`); depois de navegar pelas abas, o foco vai para o `<h1>` da
 * página nova. (Login e 404, com títulos próprios, estão em `src/rotas.titulo.integration.test.tsx`.)
 *
 * M6 — dica do marcador "Com alertas": a dica é a descrição acessível do marcador por `aria-describedby`,
 * apontando para um texto visualmente oculto **fora do link** da aba (o texto do link continua só o
 * rótulo). Sem dica, o marcador não tem `aria-describedby`. O nome `img` "Com alertas" não muda.
 *
 * F12.2 (RNF-04, revisão de responsividade de 24/11/2026) — aba ativa visível: em telas estreitas a barra de
 * abas rola na horizontal; na troca de rota, o link da aba ativa chama
 * `scrollIntoView({ inline: 'nearest', block: 'nearest' })`. O jsdom não implementa `scrollIntoView`: o
 * teste o define com um registro de quem o chamou e com quais opções.
 */

function renderizar(caminho = '/') {
  const acesso = acessoFalso({ perfil: 'admin', todasAsFiliais: true, filiais: FILIAIS })
  return render(
    <ProvedorSessaoFalso sessao={{ estado: 'autenticado', acesso }}>
      <MemoryRouter initialEntries={[caminho]}>
        <Routes>
          <Route element={<LayoutPrincipal />}>
            <Route path="/" element={<h1 tabIndex={-1}>Início</h1>} />
            <Route path="/tipos" element={<h1 tabIndex={-1}>Tipos</h1>} />
            <Route path="/apontamentos" element={<h1 tabIndex={-1}>Apontamentos</h1>} />
            <Route path="/dados-externos" element={<h1 tabIndex={-1}>Dados Externos</h1>} />
            <Route path="/fechamentos" element={<h1 tabIndex={-1}>Fechamentos</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ProvedorSessaoFalso>,
  )
}

const abas = () => screen.getByRole('navigation', { name: 'Abas' })
const linkAba = (nome: RegExp) => within(abas()).getByRole('link', { name: nome })

let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

beforeEach(() => {
  sessionStorage.clear()
  limparToken()
  definirToken('token-123')
  vi.stubEnv('VITE_API_URL', undefined)
  fetchFalso = vi.spyOn(globalThis, 'fetch')
  simularApi(fetchFalso, { [CHAVE_ROTA_ALERTAS_MENU]: () => respostaJson({ abas: {} }) })
  document.title = 'PED - Sistema de Cadastro'
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  limparToken()
})

describe('F12.1 — LayoutPrincipal: pular para o conteúdo, título por rota e dica do alerta (M4, M5, M6)', () => {
  it('M4 — "Pular para o conteúdo" é o primeiro Tab, aponta para o <main id="conteudo" tabIndex={-1}> fora das abas e do cabeçalho, e Enter ou clique levam o foco ao <main>', async () => {
    const user = usuarioRapido()
    renderizar('/tipos')
    const pular = screen.getByRole('link', { name: 'Pular para o conteúdo' })
    const principal = screen.getByRole('main')
    expect(pular).toHaveAttribute('href', '#conteudo')
    expect(principal).toHaveAttribute('id', 'conteudo')
    expect(principal).toHaveAttribute('tabindex', '-1')
    expect(abas().contains(pular)).toBe(false)
    expect(screen.getByRole('banner').contains(pular)).toBe(false)

    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    await user.tab()
    expect(pular).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(principal).toHaveFocus()

    principal.blur()
    await user.click(pular)
    expect(principal).toHaveFocus()
  })

  it('M5 — título "{Aba} · PED" por rota; navegar pela aba (clique ou Enter) troca o título e leva o foco ao <h1> da página nova', async () => {
    const user = usuarioRapido()
    renderizar('/tipos')
    await waitFor(() => expect(document.title).toBe('Tipos · PED'))

    await user.click(linkAba(/^Apontamentos/))
    await waitFor(() => expect(document.title).toBe('Apontamentos · PED'))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Apontamentos' })).toHaveFocus())

    linkAba(/^Dados Externos/).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Dados Externos' })).toHaveFocus())
    expect(document.title).toBe('Dados Externos · PED')

    await user.click(linkAba(/^Início/))
    await waitFor(() => expect(document.title).toBe('Início · PED'))
  })

  describe('M6 — dica do marcador "Com alertas" como descrição acessível', () => {
    const marcador = (nome: RegExp) => within(linkAba(nome)).queryByRole('img', { name: 'Com alertas' })
    const DICA_INDICADORES =
      '2 indicadores aguardando definição de meta · 3 indicadores com filial sem meta · 1 indicador com integração da meta pendente'

    it('cada marcador aponta, por aria-describedby, para a própria dica, visualmente oculta e fora do link da aba', async () => {
      simularApi(fetchFalso, { [CHAVE_ROTA_ALERTAS_MENU]: () => respostaJson(alertasMenuAdminApi()) })
      renderizar('/')
      await waitFor(() => expect(marcador(/^Indicadores/)).not.toBeNull())

      const sinal = marcador(/^Indicadores/)!
      const ids = sinal.getAttribute('aria-describedby')
      expect(ids).toBeTruthy()
      const descricao = document.getElementById(ids!.split(' ')[0])
      expect(descricao).not.toBeNull()
      expect(descricao).toHaveTextContent(DICA_INDICADORES)
      expect(descricao).toHaveClass('visualmente-oculto')
      expect(linkAba(/^Indicadores/).contains(descricao)).toBe(false)
      expect(linkAba(/^Indicadores/).textContent).toBe('Indicadores')
      expect(sinal).toHaveAccessibleDescription(DICA_INDICADORES)
      expect(sinal).toHaveAccessibleName('Com alertas')

      const sinalDados = marcador(/^Dados Externos/)!
      expect(document.getElementById(sinalDados.getAttribute('aria-describedby') ?? '')).toHaveTextContent(
        '4 dados externos sem integração configurada',
      )
    })

    it('aba sem dica (sem alertas) não tem marcador nem descrição pendurada', async () => {
      renderizar('/')
      await waitFor(() => expect(fetchFalso).toHaveBeenCalled())

      expect(screen.queryByRole('img', { name: 'Com alertas' })).not.toBeInTheDocument()
      expect(linkAba(/^Indicadores/)).not.toHaveAttribute('aria-describedby')
    })
  })
})

describe('F12.2 — LayoutPrincipal: a aba ativa é rolada para a área visível na troca de rota', () => {
  const original = Element.prototype.scrollIntoView
  let chamadas: { elemento: Element; opcoes: unknown }[] = []

  beforeEach(() => {
    chamadas = []
    Element.prototype.scrollIntoView = function scrollIntoViewFalso(this: Element, opcoes?: boolean | ScrollIntoViewOptions) {
      chamadas.push({ elemento: this, opcoes })
    }
  })

  afterEach(() => {
    Element.prototype.scrollIntoView = original
  })

  it('a cada troca de rota, só o link da aba que ficou ativa chama scrollIntoView({ inline: "nearest", block: "nearest" })', async () => {
    const user = usuarioRapido()
    renderizar('/')

    await user.click(linkAba(/^Fechamentos/))
    await waitFor(() => expect(chamadas[chamadas.length - 1]?.elemento).toBe(linkAba(/^Fechamentos/)))
    expect(chamadas[chamadas.length - 1].opcoes).toEqual(expect.objectContaining({ inline: 'nearest', block: 'nearest' }))

    const antes = chamadas.length
    await user.click(linkAba(/^Tipos/))
    await waitFor(() => expect(chamadas[chamadas.length - 1]?.elemento).toBe(linkAba(/^Tipos/)))
    const abasInativas = [/^Início/, /^Fechamentos/, /^Apontamentos/].map(linkAba)
    for (const chamada of chamadas.slice(antes)) expect(abasInativas).not.toContain(chamada.elemento)

    await user.click(linkAba(/^Início/))
    await waitFor(() => expect(chamadas[chamadas.length - 1]?.elemento).toBe(linkAba(/^Início/)))
    expect(linkAba(/^Início/)).toHaveAttribute('aria-current', 'page')
  })
})
