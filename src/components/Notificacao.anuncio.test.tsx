import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Notificacao } from './Notificacao'

/**
 * F12.8 (RNF-05, RNF-08; item M8 da revisão de acessibilidade da F12.1) — anúncio da `Notificacao`.
 *
 * Hoje, com `mensagem={null}` nada é renderizado e a região `role="status"` nasce junto com o texto;
 * leitores de tela costumam ignorar uma região live que já chega preenchida. Passa a valer:
 * - a região `role="status"` existe (vazia) mesmo sem mensagem, desde a montagem do componente;
 * - a mensagem entra **nessa mesma região** (o mesmo elemento do DOM), sem recriá-la — inclusive
 *   quando a mensagem troca ou quando uma nova chega depois de a anterior ter sido limpa;
 * - a região vazia não fica escondida da árvore de acessibilidade (`hidden`/`aria-hidden`);
 * - a notificação continua sumindo em cerca de 3 s (padrão 3000 ms, RNF-08).
 */
describe('F12.8 — Notificacao: região de status presente antes do texto e duração de 3 s (RNF-05, M8)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sem mensagem, a região de status já existe na página, vazia e acessível', () => {
    render(<Notificacao mensagem={null} onFechar={() => {}} />)

    const regiao = screen.getByRole('status')
    expect(regiao.textContent?.trim()).toBe('')
    expect(regiao).not.toHaveAttribute('hidden')
    expect(regiao).not.toHaveAttribute('aria-hidden', 'true')
  })

  it('a mensagem entra na mesma região que já existia (o elemento não é recriado)', () => {
    const { rerender } = render(<Notificacao mensagem={null} onFechar={() => {}} />)
    const regiaoAntes = screen.getByRole('status')

    rerender(<Notificacao mensagem="Tipo cadastrado." onFechar={() => {}} />)

    const regiaoDepois = screen.getByRole('status')
    expect(regiaoDepois).toBe(regiaoAntes)
    expect(regiaoDepois).toHaveTextContent('Tipo cadastrado.')
  })

  it('a troca de uma mensagem por outra acontece na mesma região', () => {
    const { rerender } = render(<Notificacao mensagem={null} onFechar={() => {}} />)
    const regiao = screen.getByRole('status')

    rerender(<Notificacao mensagem="Primeira" onFechar={() => {}} />)
    rerender(<Notificacao mensagem="Segunda" onFechar={() => {}} />)

    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao).toHaveTextContent('Segunda')
  })

  it('depois de limpa (mensagem null), a região continua na página, vazia, e recebe a próxima mensagem', () => {
    const { rerender } = render(<Notificacao mensagem="Tipo cadastrado." onFechar={() => {}} />)
    const regiao = screen.getByRole('status')

    rerender(<Notificacao mensagem={null} onFechar={() => {}} />)
    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao.textContent?.trim()).toBe('')

    rerender(<Notificacao mensagem="Tipo excluído." onFechar={() => {}} />)
    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao).toHaveTextContent('Tipo excluído.')
  })

  it('a troca do tipo (sucesso → erro) também mantém a mesma região', () => {
    const { rerender } = render(<Notificacao mensagem={null} onFechar={() => {}} />)
    const regiao = screen.getByRole('status')

    rerender(<Notificacao mensagem="Falhou" tipo="erro" onFechar={() => {}} />)

    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao).toHaveClass('notificacao--erro')
  })

  it('a mensagem que chega depois da montagem some em 3 s (padrão 3000 ms) e a região fica vazia após o pai limpar', () => {
    const onFechar = vi.fn()
    const { rerender } = render(<Notificacao mensagem={null} onFechar={onFechar} />)

    rerender(<Notificacao mensagem="Tipo cadastrado." onFechar={onFechar} />)
    act(() => {
      vi.advanceTimersByTime(2999)
    })
    expect(onFechar).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Tipo cadastrado.')

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onFechar).toHaveBeenCalledTimes(1)

    rerender(<Notificacao mensagem={null} onFechar={onFechar} />)
    expect(screen.getByRole('status').textContent?.trim()).toBe('')
  })
})
