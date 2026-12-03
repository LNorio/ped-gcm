import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { usuarioRapido } from '../test/usuario'
import { Dialogo } from './Dialogo'

/**
 * Acessibilidade do `Dialogo` (RNF-05).
 *
 * F12.7 (M1 da revisão da F12.1) — portal com `inert` no restante da página:
 * - o diálogo é renderizado em um portal no `document.body` (fora do contêiner da página que o abriu);
 * - enquanto ele está aberto, o restante da página (todos os outros filhos do `<body>`) fica `inert`; o
 *   diálogo do topo nunca fica dentro de um elemento `inert`;
 * - pilha de diálogos (F1.8): só o do topo fica interativo; ao fechar o de cima, o de baixo volta a ser
 *   interativo (a página continua `inert`) e o foco volta ao elemento que abriu o de cima;
 * - ao fechar o último diálogo (ou desmontá-lo aberto), o `inert` sai de todos os elementos e o foco volta
 *   ao elemento que abriu o diálogo.
 *
 * F12.1 (revisão de acessibilidade de 24/11/2026):
 * - M2 — o `iframe` (PDF embutido) entra no ciclo do Tab; Shift+Tab no primeiro focável vai para o
 *   `iframe` quando ele é o último, e Tab no `iframe` volta ao primeiro. Como as teclas dentro do `iframe`
 *   não chegam ao `document` da página, o foco que chegar a um elemento **fora** do painel do diálogo do
 *   topo volta para dentro dele;
 * - M3 — fechar quando o elemento que abriu não existe mais: o foco vai para `focoAoFechar` (se informada
 *   e ainda na página); senão, o `<h1>` da página (ou o `<main>` que o contém); sem `<h1>`, o `<main>`.
 *   Se o elemento que abriu ainda existe, o foco volta para ele (F1.8).
 */

/** Filho direto do `<body>` que contém o elemento (a "raiz" onde ele foi montado). */
function raizNoBody(elemento: HTMLElement): HTMLElement | null {
  let atual: HTMLElement | null = elemento
  while (atual && atual.parentElement !== document.body) atual = atual.parentElement
  return atual
}

const estaInerte = (elemento: HTMLElement) => elemento.closest('[inert]') !== null

describe('F12.7 — Dialogo em portal com inert no restante da página (RNF-05, M1)', () => {
  const extras: HTMLElement[] = []

  afterEach(() => {
    extras.splice(0).forEach((elemento) => elemento.remove())
  })

  function PaginaComDialogo({ inicialAberto = false }: { inicialAberto?: boolean }) {
    const [aberto, setAberto] = useState(inicialAberto)
    return (
      <>
        <h1>Tipos de apontamento</h1>
        <button type="button" onClick={() => setAberto(true)}>
          Abrir diálogo
        </button>
        <a href="#conteudo">Link da página</a>
        <Dialogo aberto={aberto} titulo="Excluir tipo" onFechar={() => setAberto(false)}>
          <p>O tipo será removido.</p>
          <button type="button">Confirmar</button>
        </Dialogo>
      </>
    )
  }

  function adicionarLateral(): HTMLElement {
    const lateral = document.createElement('div')
    lateral.textContent = 'Conteúdo lateral'
    document.body.appendChild(lateral)
    extras.push(lateral)
    return lateral
  }

  it('aberto: diálogo modal nomeado, em portal no document.body; a página e os outros elementos do <body> ficam inert; ao desmontar, o inert sai', () => {
    const lateral = adicionarLateral()
    const { container, unmount } = render(<PaginaComDialogo inicialAberto />)

    const dialogo = screen.getByRole('dialog', { name: 'Excluir tipo' })
    expect(dialogo).toHaveAttribute('aria-modal', 'true')
    expect(within(dialogo).getByRole('button', { name: 'Confirmar' })).toBeInTheDocument()
    expect(document.body).toContainElement(dialogo)
    expect(container).not.toContainElement(dialogo)
    expect(raizNoBody(dialogo)).not.toBe(container)

    expect(container).toHaveAttribute('inert')
    expect(lateral).toHaveAttribute('inert')
    expect(estaInerte(screen.getByRole('button', { name: 'Abrir diálogo' }))).toBe(true)
    expect(estaInerte(dialogo)).toBe(false)

    unmount()

    expect(document.querySelector('[inert]')).toBeNull()
  })

  it('fechado não há inert; fechar por "Fechar" ou Esc tira o inert e devolve o foco ao botão que abriu; reabrir aplica o inert de novo', async () => {
    const user = usuarioRapido()
    const { container } = render(<PaginaComDialogo />)
    const abrir = screen.getByRole('button', { name: 'Abrir diálogo' })
    expect(container).not.toHaveAttribute('inert')
    expect(document.querySelector('[inert]')).toBeNull()

    await user.click(abrir)
    expect(container).toHaveAttribute('inert')
    await user.click(within(screen.getByRole('dialog', { name: 'Excluir tipo' })).getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(abrir).toHaveFocus()

    await user.click(abrir)
    expect(container).toHaveAttribute('inert')
    expect(estaInerte(screen.getByRole('dialog', { name: 'Excluir tipo' }))).toBe(false)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(abrir).toHaveFocus()
  })

  describe('pilha de diálogos (F1.8)', () => {
    function Empilhados() {
      const [base, setBase] = useState(false)
      const [topo, setTopo] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setBase(true)}>
            Editar metas
          </button>
          <Dialogo aberto={base} titulo="Editar metas" onFechar={() => setBase(false)}>
            <input aria-label="Motivo" />
            <button type="button" onClick={() => setTopo(true)}>
              Abrir histórico
            </button>
          </Dialogo>
          <Dialogo aberto={topo} titulo="Histórico de metas" onFechar={() => setTopo(false)}>
            <button type="button">Primeira ação</button>
          </Dialogo>
        </>
      )
    }

    async function abrirOsDois() {
      const user = usuarioRapido()
      const utils = render(<Empilhados />)
      await user.click(screen.getByRole('button', { name: 'Editar metas' }))
      const base = screen.getByRole('dialog', { name: 'Editar metas' })
      await user.click(within(base).getByRole('button', { name: 'Abrir histórico' }))
      const topo = screen.getByRole('dialog', { name: 'Histórico de metas' })
      return { user, ...utils, base, topo }
    }

    it('os dois ficam no document.body; só o de cima fica interativo; reabrir o de cima deixa o de baixo inert de novo', async () => {
      const { user, container, base, topo } = await abrirOsDois()

      expect(container).not.toContainElement(base)
      expect(container).not.toContainElement(topo)
      expect(base).not.toContainElement(topo)
      expect(container).toHaveAttribute('inert')
      expect(estaInerte(base)).toBe(true)
      expect(estaInerte(topo)).toBe(false)

      await user.keyboard('{Escape}')
      await user.click(within(screen.getByRole('dialog', { name: 'Editar metas' })).getByRole('button', { name: 'Abrir histórico' }))

      expect(estaInerte(screen.getByRole('dialog', { name: 'Editar metas' }))).toBe(true)
      expect(estaInerte(screen.getByRole('dialog', { name: 'Histórico de metas' }))).toBe(false)
    })

    it('fechar o de cima reativa o de baixo (página ainda inert, foco em "Abrir histórico"); fechar os dois tira o inert e devolve o foco a "Editar metas"', async () => {
      const { user, container } = await abrirOsDois()

      await user.keyboard('{Escape}')

      const base = screen.getByRole('dialog', { name: 'Editar metas' })
      expect(screen.queryByRole('dialog', { name: 'Histórico de metas' })).not.toBeInTheDocument()
      expect(estaInerte(base)).toBe(false)
      expect(container).toHaveAttribute('inert')
      expect(within(base).getByRole('button', { name: 'Abrir histórico' })).toHaveFocus()

      await user.keyboard('{Escape}')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.querySelector('[inert]')).toBeNull()
      expect(screen.getByRole('button', { name: 'Editar metas' })).toHaveFocus()
    })
  })
})

describe('F12.1 — Dialogo: foco com iframe e ao fechar sem o gatilho (M2, M3)', () => {
  describe('M2 — iframe no ciclo do Tab', () => {
    function renderizarComIframe(conteudo?: ReactNode) {
      render(
        <>
          <Dialogo aberto titulo="Imagem" onFechar={() => {}}>
            {conteudo ?? (
              <>
                <button type="button">Exportar</button>
                <iframe title="PDF da imagem" src="about:blank" />
              </>
            )}
          </Dialogo>
          <button type="button">Fora do diálogo</button>
        </>,
      )
      const dialogo = screen.getByRole('dialog', { name: 'Imagem' })
      return {
        dialogo,
        fechar: within(dialogo).getByRole('button', { name: 'Fechar' }),
        iframe: within(dialogo).getByTitle('PDF da imagem'),
      }
    }

    const focarFora = () =>
      act(() => {
        screen.getByRole('button', { name: 'Fora do diálogo' }).focus()
      })

    it('Shift+Tab no primeiro focável vai para o iframe (último); Tab no iframe volta ao primeiro; o foco que sai do iframe para fora volta ao diálogo', async () => {
      const user = usuarioRapido()
      const { dialogo, fechar, iframe } = renderizarComIframe()
      fechar.focus()

      await user.tab({ shift: true })
      expect(iframe).toHaveFocus()

      const evento = fireEvent.keyDown(iframe, { key: 'Tab' })
      expect(evento).toBe(false) // preventDefault: o diálogo controla o destino
      expect(fechar).toHaveFocus()

      iframe.focus()
      focarFora()
      expect(dialogo.contains(document.activeElement)).toBe(true)
      expect(document.activeElement).not.toBe(document.body)
    })

    it('com o iframe no meio, o foco que sai dele para fora do diálogo também volta para dentro', () => {
      const { dialogo, iframe } = renderizarComIframe(
        <>
          <iframe title="PDF da imagem" src="about:blank" />
          <a href="blob:teste/1">Abrir PDF em nova aba</a>
        </>,
      )
      iframe.focus()

      focarFora()

      expect(dialogo.contains(document.activeElement)).toBe(true)
    })

    it('sem diálogo aberto, o foco fora não é puxado de volta', () => {
      render(
        <>
          <Dialogo aberto={false} titulo="Imagem" onFechar={() => {}}>
            <iframe title="PDF da imagem" src="about:blank" />
          </Dialogo>
          <button type="button">Fora do diálogo</button>
        </>,
      )

      focarFora()

      expect(screen.getByRole('button', { name: 'Fora do diálogo' })).toHaveFocus()
    })
  })

  describe('M3 — fechar quando o elemento que abriu não existe mais', () => {
    /**
     * Tela com o gatilho de uma "linha" que abre o diálogo; "Excluir" fecha o diálogo e remove a linha
     * (com o gatilho) na mesma atualização, como uma exclusão pelo menu de ações.
     */
    function Tela({ comTitulo = true, comFocoAoFechar = false }: { comTitulo?: boolean; comFocoAoFechar?: boolean }) {
      const [aberto, setAberto] = useState(false)
      const [linha, setLinha] = useState(true)
      const destino = useRef<HTMLButtonElement>(null)
      const focoAoFechar: RefObject<HTMLElement | null> | undefined = comFocoAoFechar ? destino : undefined
      return (
        <main id="conteudo" tabIndex={-1}>
          {comTitulo ? <h1>Tipos</h1> : null}
          <button ref={destino} type="button">
            Novo tipo
          </button>
          {linha ? (
            <button type="button" onClick={() => setAberto(true)}>
              Ações da linha
            </button>
          ) : null}
          <Dialogo aberto={aberto} titulo="Excluir tipo" onFechar={() => setAberto(false)} focoAoFechar={focoAoFechar}>
            <button
              type="button"
              onClick={() => {
                setLinha(false)
                setAberto(false)
              }}
            >
              Excluir
            </button>
            <button type="button" onClick={() => setAberto(false)}>
              Cancelar
            </button>
          </Dialogo>
        </main>
      )
    }

    async function abrirEClicar(botao: 'Excluir' | 'Cancelar') {
      const user = usuarioRapido()
      await user.click(screen.getByRole('button', { name: 'Ações da linha' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: botao }))
    }

    it('com focoAoFechar: Cancelar (gatilho ainda na página) devolve o foco ao gatilho; Excluir (gatilho removido) leva o foco ao elemento indicado', async () => {
      render(<Tela comFocoAoFechar />)

      await abrirEClicar('Cancelar')
      expect(screen.getByRole('button', { name: 'Ações da linha' })).toHaveFocus()

      await abrirEClicar('Excluir')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Ações da linha' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Novo tipo' })).toHaveFocus()
    })

    it('sem focoAoFechar, o foco vai para o <h1> da página (ou o <main> que o contém), nunca para o <body>', async () => {
      render(<Tela />)

      await abrirEClicar('Excluir')

      expect(document.activeElement).not.toBe(document.body)
      expect([screen.getByRole('heading', { level: 1, name: 'Tipos' }), screen.getByRole('main')]).toContain(document.activeElement)
    })

    it('sem <h1>, o foco vai para o <main>', async () => {
      render(<Tela comTitulo={false} />)

      await abrirEClicar('Excluir')

      expect(screen.getByRole('main')).toHaveFocus()
    })
  })
})
