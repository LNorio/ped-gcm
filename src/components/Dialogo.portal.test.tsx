import { render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { usuarioRapido } from '../test/usuario'
import { Dialogo } from './Dialogo'

/**
 * F12.7 (RNF-05; item M1 da revisão de acessibilidade da F12.1) — `Dialogo` em portal com `inert` no
 * restante da página.
 *
 * - O diálogo é renderizado em um portal no `document.body` (fora do contêiner da página que o abriu).
 * - Enquanto ele está aberto, o restante da página (todos os outros filhos do `<body>`) fica com o
 *   atributo `inert`, para o leitor de tela e o teclado não alcançarem o conteúdo atrás do diálogo.
 *   O diálogo do topo nunca fica dentro de um elemento `inert`.
 * - Pilha de diálogos (F1.8, diálogo sobre diálogo): só o diálogo do topo fica interativo; o de baixo
 *   também fica `inert` enquanto o de cima está aberto. Ao fechar o de cima, o de baixo volta a ser
 *   interativo (a página continua `inert`) e o foco volta ao elemento que abriu o de cima.
 * - Ao fechar o último diálogo (ou desmontá-lo aberto), o `inert` sai de todos os elementos e o foco
 *   volta ao elemento que abriu o diálogo.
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

  describe('portal', () => {
    it('o diálogo aberto é renderizado no document.body, fora do contêiner da página', () => {
      const { container } = render(<PaginaComDialogo inicialAberto />)

      const dialogo = screen.getByRole('dialog', { name: 'Excluir tipo' })
      expect(document.body).toContainElement(dialogo)
      expect(container).not.toContainElement(dialogo)
      expect(raizNoBody(dialogo)).not.toBe(container)
    })

    it('continua sendo um diálogo modal nomeado pelo título', () => {
      render(<PaginaComDialogo inicialAberto />)

      const dialogo = screen.getByRole('dialog', { name: 'Excluir tipo' })
      expect(dialogo).toHaveAttribute('aria-modal', 'true')
      expect(within(dialogo).getByRole('button', { name: 'Confirmar' })).toBeInTheDocument()
    })

  })

  describe('inert no restante da página', () => {
    it('enquanto aberto, o contêiner da página fica com inert e o diálogo não', () => {
      const { container } = render(<PaginaComDialogo inicialAberto />)

      expect(container).toHaveAttribute('inert')
      expect(estaInerte(screen.getByRole('button', { name: 'Abrir diálogo' }))).toBe(true)
      expect(estaInerte(screen.getByRole('dialog', { name: 'Excluir tipo' }))).toBe(false)
    })

    it('outros elementos do <body> (fora do contêiner da página) também ficam com inert', () => {
      const lateral = document.createElement('div')
      lateral.textContent = 'Conteúdo lateral'
      document.body.appendChild(lateral)
      extras.push(lateral)

      render(<PaginaComDialogo inicialAberto />)

      expect(lateral).toHaveAttribute('inert')
    })

    it('fechado, a página não tem inert', () => {
      const { container } = render(<PaginaComDialogo />)

      expect(container).not.toHaveAttribute('inert')
      expect(document.querySelector('[inert]')).toBeNull()
    })

    it('ao fechar pelo botão "Fechar", o inert sai e o foco volta ao botão que abriu o diálogo', async () => {
      const user = usuarioRapido()
      const { container } = render(<PaginaComDialogo />)
      const abrir = screen.getByRole('button', { name: 'Abrir diálogo' })

      await user.click(abrir)
      expect(container).toHaveAttribute('inert')

      await user.click(within(screen.getByRole('dialog', { name: 'Excluir tipo' })).getByRole('button', { name: 'Fechar' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.querySelector('[inert]')).toBeNull()
      expect(abrir).toHaveFocus()
    })

    it('ao fechar com Esc, o inert sai e o foco volta ao botão que abriu o diálogo', async () => {
      const user = usuarioRapido()
      render(<PaginaComDialogo />)
      const abrir = screen.getByRole('button', { name: 'Abrir diálogo' })

      await user.click(abrir)
      await user.keyboard('{Escape}')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.querySelector('[inert]')).toBeNull()
      expect(abrir).toHaveFocus()
    })

    it('ao desmontar com o diálogo aberto, o inert sai de todos os elementos', () => {
      const lateral = document.createElement('div')
      document.body.appendChild(lateral)
      extras.push(lateral)
      const { unmount } = render(<PaginaComDialogo inicialAberto />)
      expect(lateral).toHaveAttribute('inert')

      unmount()

      expect(document.querySelector('[inert]')).toBeNull()
    })

    it('reabrir o diálogo aplica o inert de novo', async () => {
      const user = usuarioRapido()
      const { container } = render(<PaginaComDialogo />)

      await user.click(screen.getByRole('button', { name: 'Abrir diálogo' }))
      await user.keyboard('{Escape}')
      await user.click(screen.getByRole('button', { name: 'Abrir diálogo' }))

      expect(container).toHaveAttribute('inert')
      expect(estaInerte(screen.getByRole('dialog', { name: 'Excluir tipo' }))).toBe(false)
    })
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

    it('os dois diálogos ficam no document.body, fora do contêiner da página', async () => {
      const { container, base, topo } = await abrirOsDois()

      expect(container).not.toContainElement(base)
      expect(container).not.toContainElement(topo)
      expect(base).not.toContainElement(topo)
    })

    it('com o diálogo de cima aberto, só ele fica interativo: a página e o diálogo de baixo ficam inert', async () => {
      const { container, base, topo } = await abrirOsDois()

      expect(container).toHaveAttribute('inert')
      expect(estaInerte(base)).toBe(true)
      expect(estaInerte(topo)).toBe(false)
    })

    it('ao fechar o de cima, o de baixo volta a ser interativo, a página continua inert e o foco volta a "Abrir histórico"', async () => {
      const { user, container } = await abrirOsDois()

      await user.keyboard('{Escape}')

      const base = screen.getByRole('dialog', { name: 'Editar metas' })
      expect(screen.queryByRole('dialog', { name: 'Histórico de metas' })).not.toBeInTheDocument()
      expect(estaInerte(base)).toBe(false)
      expect(container).toHaveAttribute('inert')
      expect(within(base).getByRole('button', { name: 'Abrir histórico' })).toHaveFocus()
    })

    it('ao fechar os dois, o inert sai da página e o foco volta ao botão que abriu o primeiro diálogo', async () => {
      const { user } = await abrirOsDois()

      await user.keyboard('{Escape}')
      await user.keyboard('{Escape}')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.querySelector('[inert]')).toBeNull()
      expect(screen.getByRole('button', { name: 'Editar metas' })).toHaveFocus()
    })

    it('reabrir o de cima depois de fechá-lo deixa o de baixo inert de novo', async () => {
      const { user } = await abrirOsDois()

      await user.keyboard('{Escape}')
      const base = screen.getByRole('dialog', { name: 'Editar metas' })
      await user.click(within(base).getByRole('button', { name: 'Abrir histórico' }))

      expect(estaInerte(base)).toBe(true)
      expect(estaInerte(screen.getByRole('dialog', { name: 'Histórico de metas' }))).toBe(false)
    })
  })
})
