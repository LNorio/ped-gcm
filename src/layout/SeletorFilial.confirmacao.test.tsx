import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Filial } from '../types/dominio'
import { usuarioRapido } from '../test/usuario'
import { SeletorFilial } from './SeletorFilial'

const FILIAIS: Filial[] = [
  { codigo: '100', nome: 'MATRIZ', empresa: null },
  { codigo: '101', nome: 'CAMPO GRANDE', empresa: null },
  { codigo: '102', nome: 'DOURADOS', empresa: null },
]

/**
 * F12.9 (RNF-05, item M7 da revisão de acessibilidade de 24/11/2026) — seletor de filial do cabeçalho:
 * a filial troca só ao confirmar. Decisão do usuário de 02/12/2026.
 *
 * Antes, o `<select>` nativo chamava `onChange` a cada seta (no Chrome e no Firefox, com a lista fechada,
 * ↓/↑ mudam o valor e disparam `change` na hora), trocando a filial e recarregando a tela a cada passo.
 *
 * Regra:
 * - as setas (↓/↑) apenas navegam e destacam a opção (o seletor mostra a opção destacada), sem chamar
 *   `onChange`;
 * - Enter confirma: chama `onChange` uma vez com a opção destacada (sem chamada se for a filial atual);
 * - Escape cancela: o seletor volta a mostrar a filial atual (`valor`), sem chamar `onChange`;
 * - escolher com o ponteiro (clique na lista) continua confirmando na hora (F2.4).
 *
 * Interface mantida (compatível com os testes de F2.4 e das abas): o `<select>` nativo (role combobox
 * "Filial", com as `option`) e as props `filiais`, `todasAsFiliais`, `valor` e `onChange`. A navegação
 * pelas setas é simulada como no navegador: `keydown` da seta seguido de `change` com o novo valor.
 */
describe('F12.9 — Seletor de filial: troca só ao confirmar (M7, decisão de 02/12/2026)', () => {
  const seletor = () => screen.getByRole('combobox', { name: 'Filial' })

  /** Seta com a lista fechada, como no navegador: keydown da tecla e `change` imediato com o valor novo. */
  function seta(tecla: 'ArrowDown' | 'ArrowUp', novoValor: string) {
    const elemento = seletor()
    elemento.focus()
    fireEvent.keyDown(elemento, { key: tecla, code: tecla })
    fireEvent.change(elemento, { target: { value: novoValor } })
    fireEvent.keyUp(elemento, { key: tecla, code: tecla })
  }

  function Controlado({ inicial, onChange }: { inicial: string; onChange: (valor: string) => void }) {
    const [valor, setValor] = useState(inicial)
    return (
      <>
        <SeletorFilial
          filiais={FILIAIS}
          todasAsFiliais
          valor={valor}
          onChange={(novo) => {
            onChange(novo)
            setValor(novo)
          }}
        />
        <p>Filial atual: {valor}</p>
      </>
    )
  }

  it('↓ apenas destaca a próxima opção: o seletor mostra a opção destacada e onChange não é chamado', () => {
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="todas" onChange={onChange} />)

    seta('ArrowDown', '100')

    expect(onChange).not.toHaveBeenCalled()
    expect(seletor()).toHaveValue('100')
  })

  it('várias setas seguidas (↓, ↓, ↑) não trocam a filial em nenhum passo', () => {
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="todas" onChange={onChange} />)

    seta('ArrowDown', '100')
    seta('ArrowDown', '101')
    seta('ArrowUp', '100')

    expect(onChange).not.toHaveBeenCalled()
    expect(seletor()).toHaveValue('100')
  })

  it('Enter confirma a opção destacada: onChange é chamado uma única vez com o código dela', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="todas" onChange={onChange} />)

    seta('ArrowDown', '100')
    seta('ArrowDown', '101')
    await user.keyboard('{Enter}')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('101')
  })

  it('Enter confirma também "Todas as filiais" (valor "todas")', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="100" onChange={onChange} />)

    seta('ArrowUp', 'todas')
    expect(onChange).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('todas')
  })

  it('depois de confirmar, o seletor mostra a filial confirmada', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<Controlado inicial="todas" onChange={onChange} />)

    seta('ArrowDown', '100')
    seta('ArrowDown', '101')
    await user.keyboard('{Enter}')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(seletor()).toHaveValue('101')
    expect(screen.getByText('Filial atual: 101')).toBeInTheDocument()
  })

  it('Escape cancela a navegação: o seletor volta à filial atual e onChange não é chamado', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="todas" onChange={onChange} />)

    seta('ArrowDown', '100')
    seta('ArrowDown', '101')
    await user.keyboard('{Escape}')

    expect(onChange).not.toHaveBeenCalled()
    expect(seletor()).toHaveValue('todas')
  })

  it('Enter depois de Escape não troca a filial (a navegação cancelada não fica pendente)', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="todas" onChange={onChange} />)

    seta('ArrowDown', '100')
    await user.keyboard('{Escape}')
    await user.keyboard('{Enter}')

    expect(onChange).not.toHaveBeenCalled()
    expect(seletor()).toHaveValue('todas')
  })

  it('Enter sem ter navegado (opção destacada = filial atual) não chama onChange', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="101" onChange={onChange} />)

    seletor().focus()
    await user.keyboard('{Enter}')

    expect(onChange).not.toHaveBeenCalled()
    expect(seletor()).toHaveValue('101')
  })

  it('navegar até voltar à filial atual e confirmar não chama onChange', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="101" onChange={onChange} />)

    seta('ArrowDown', '102')
    seta('ArrowUp', '101')
    await user.keyboard('{Enter}')

    expect(onChange).not.toHaveBeenCalled()
  })

  it('escolher com o ponteiro depois de navegar pelas setas confirma na hora a opção clicada', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={FILIAIS} todasAsFiliais valor="todas" onChange={onChange} />)

    seta('ArrowDown', '100')
    await user.selectOptions(seletor(), '102')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('102')
  })

  it('acesso a várias filiais (sem "Todas"): as setas também só destacam e o Enter confirma', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn<(valor: string) => void>()
    render(<SeletorFilial filiais={[FILIAIS[1], FILIAIS[2]]} todasAsFiliais={false} valor="101" onChange={onChange} />)

    seta('ArrowDown', '102')
    expect(onChange).not.toHaveBeenCalled()
    expect(seletor()).toHaveValue('102')

    await user.keyboard('{Enter}')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('102')
  })
})
