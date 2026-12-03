import { render, screen, within } from '@testing-library/react'
import { colar, usuarioRapido } from '../test/usuario'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Dialogo } from './Dialogo'

function Harness({ onFechar }: { onFechar?: () => void }) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setAberto(true)}>
        Abrir
      </button>
      <button type="button">Outro botão da página</button>
      <Dialogo
        aberto={aberto}
        titulo="Excluir apontamento"
        onFechar={() => {
          onFechar?.()
          setAberto(false)
        }}
        acoes={
          <>
            <button type="button">Cancelar</button>
            <button type="button">Excluir</button>
          </>
        }
      >
        <p>Esta ação é definitiva.</p>
        <input aria-label="Motivo" />
      </Dialogo>
    </>
  )
}

describe('F1.8 — Dialogo modal acessível', () => {
  it('não renderiza nada quando fechado e não altera a rolagem da página', () => {
    document.body.style.overflow = ''
    render(
      <Dialogo aberto={false} titulo="Título" onFechar={() => {}}>
        <p>Conteúdo</p>
      </Dialogo>,
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('Conteúdo')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })

  it('quando aberto, é um dialog modal nomeado pelo título, com descrição acessível, conteúdo e ações', () => {
    render(
      <Dialogo
        aberto
        titulo="Excluir apontamento"
        descricao="O apontamento será removido."
        onFechar={() => {}}
        acoes={<button type="button">Confirmar</button>}
      >
        <p>Esta ação é definitiva.</p>
      </Dialogo>,
    )

    const dialogo = screen.getByRole('dialog', { name: 'Excluir apontamento' })
    expect(dialogo).toHaveAttribute('aria-modal', 'true')
    expect(dialogo).toHaveAccessibleDescription('O apontamento será removido.')
    expect(within(dialogo).getByRole('heading', { name: 'Excluir apontamento' })).toBeInTheDocument()
    expect(within(dialogo).getByText('Esta ação é definitiva.')).toBeInTheDocument()
    expect(within(dialogo).getByRole('button', { name: 'Confirmar' })).toBeInTheDocument()
  })

  it('o botão "Fechar" e o Esc chamam onFechar', async () => {
    const user = usuarioRapido()
    const onFechar = vi.fn()
    render(
      <Dialogo aberto titulo="Confirmar" onFechar={onFechar}>
        <p>Conteúdo</p>
      </Dialogo>,
    )

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fechar' }))
    expect(onFechar).toHaveBeenCalledTimes(1)

    await user.keyboard('{Escape}')
    expect(onFechar).toHaveBeenCalledTimes(2)
  })

  it('ao abrir, move o foco para dentro e o prende: Tab no último e Shift+Tab no primeiro continuam no diálogo', async () => {
    const user = usuarioRapido()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    const dialogo = screen.getByRole('dialog')
    expect(dialogo).toContainElement(document.activeElement as HTMLElement)

    within(dialogo).getByRole('button', { name: 'Excluir' }).focus()
    await user.tab()
    expect(dialogo).toContainElement(document.activeElement as HTMLElement)
    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Outro botão da página' }))

    within(dialogo).getAllByRole('button')[0].focus()
    await user.tab({ shift: true })
    expect(dialogo).toContainElement(document.activeElement as HTMLElement)
  })

  it('Tab a partir do próprio painel, sem campos no conteúdo, mantém o foco dentro do diálogo', async () => {
    const user = usuarioRapido()
    render(
      <Dialogo aberto titulo="Aviso" onFechar={() => {}}>
        <p>Somente texto, sem elementos focáveis.</p>
      </Dialogo>,
    )
    const dialogo = screen.getByRole('dialog')
    dialogo.focus()
    expect(dialogo).toHaveFocus()

    await user.tab()
    expect(dialogo).toContainElement(document.activeElement as HTMLElement)

    await user.tab()
    expect(dialogo).toContainElement(document.activeElement as HTMLElement)

    await user.tab({ shift: true })
    expect(dialogo).toContainElement(document.activeElement as HTMLElement)
  })

  it('bloqueia a rolagem enquanto aberto; ao fechar com Esc, restaura a rolagem e devolve o foco a quem abriu', async () => {
    const user = usuarioRapido()
    const onFechar = vi.fn()
    document.body.style.overflow = 'auto'
    render(<Harness onFechar={onFechar} />)
    const abrir = screen.getByRole('button', { name: 'Abrir' })
    expect(document.body.style.overflow).toBe('auto')

    await user.click(abrir)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('hidden')

    await user.keyboard('{Escape}')
    expect(onFechar).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('auto')
    expect(abrir).toHaveFocus()

    document.body.style.overflow = ''
  })

  it('restaura a rolagem da página ao desmontar enquanto ainda aberto', () => {
    document.body.style.overflow = ''
    const { unmount } = render(
      <Dialogo aberto titulo="Confirmar" onFechar={() => {}}>
        <p>Conteúdo</p>
      </Dialogo>,
    )
    expect(document.body.style.overflow).toBe('hidden')

    unmount()

    expect(document.body.style.overflow).toBe('')
  })
})

/**
 * Diálogos empilhados (F1.8 — revisão da F9 em 13/11/2026): um diálogo aberto por cima de outro (ex.:
 * "Histórico de metas" por cima de "Editar metas"). Só o diálogo de cima responde ao teclado:
 * - Esc fecha só o de cima; o de baixo continua aberto, com o que foi digitado, e recebe o foco de volta
 *   no elemento que abriu o de cima; um novo Esc fecha o de baixo;
 * - Tab/Shift+Tab seguem a ordem normal dentro do de cima e ficam presos nele (nunca vão para o de baixo).
 */
describe('F1.8 — Dialogo empilhado (só o diálogo de cima responde a Esc e Tab)', () => {
  function Empilhados({ onFecharBase, onFecharTopo }: { onFecharBase: () => void; onFecharTopo: () => void }) {
    const [base, setBase] = useState(true)
    const [topo, setTopo] = useState(false)
    return (
      <>
        <button type="button">Botão da página</button>
        <Dialogo
          aberto={base}
          titulo="Editar metas"
          onFechar={() => {
            onFecharBase()
            setBase(false)
          }}
        >
          <input aria-label="Motivo" />
          <button type="button" onClick={() => setTopo(true)}>
            Abrir histórico
          </button>
        </Dialogo>
        <Dialogo
          aberto={topo}
          titulo="Histórico de metas"
          onFechar={() => {
            onFecharTopo()
            setTopo(false)
          }}
        >
          <button type="button">Primeira ação</button>
          <button type="button">Segunda ação</button>
        </Dialogo>
      </>
    )
  }

  async function abrirOsDois() {
    const user = usuarioRapido()
    const onFecharBase = vi.fn()
    const onFecharTopo = vi.fn()
    render(<Empilhados onFecharBase={onFecharBase} onFecharTopo={onFecharTopo} />)
    const base = screen.getByRole('dialog', { name: 'Editar metas' })
    await colar(user, within(base).getByRole('textbox', { name: 'Motivo' }), 'sazonalidade')
    await user.click(within(base).getByRole('button', { name: 'Abrir histórico' }))
    const topo = screen.getByRole('dialog', { name: 'Histórico de metas' })
    return { user, onFecharBase, onFecharTopo, base, topo }
  }

  it('Esc fecha só o de cima (o de baixo segue com o que foi digitado e o foco volta ao botão que o abriu); um segundo Esc fecha o de baixo', async () => {
    const { user, onFecharBase, onFecharTopo } = await abrirOsDois()

    await user.keyboard('{Escape}')

    expect(onFecharTopo).toHaveBeenCalledTimes(1)
    expect(onFecharBase).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Histórico de metas' })).not.toBeInTheDocument()
    const base = screen.getByRole('dialog', { name: 'Editar metas' })
    expect(within(base).getByRole('textbox', { name: 'Motivo' })).toHaveValue('sazonalidade')
    expect(within(base).getByRole('button', { name: 'Abrir histórico' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(onFecharTopo).toHaveBeenCalledTimes(1)
    expect(onFecharBase).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Tab e Shift+Tab seguem a ordem normal dentro do de cima e, nas pontas, dão a volta nele sem passar pelo de baixo', async () => {
    const { user, topo, base } = await abrirOsDois()
    const primeira = within(topo).getByRole('button', { name: 'Primeira ação' })
    const segunda = within(topo).getByRole('button', { name: 'Segunda ação' })
    const fechar = within(topo).getByRole('button', { name: 'Fechar' })

    primeira.focus()
    await user.tab()
    expect(segunda).toHaveFocus()

    await user.tab({ shift: true })
    expect(primeira).toHaveFocus()

    segunda.focus()
    await user.tab()
    expect(fechar).toHaveFocus()
    expect(base).not.toContainElement(document.activeElement as HTMLElement)

    await user.tab({ shift: true })
    expect(segunda).toHaveFocus()
    expect(base).not.toContainElement(document.activeElement as HTMLElement)
  })
})
