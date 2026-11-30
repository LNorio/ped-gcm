import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Sessao } from '../sessao/SessaoProvider'
import { ProvedorSessaoFalso } from '../test/ProvedorSessaoFalso'
import { FILIAIS, acessoFalso } from '../test/sessaoFalsa'
import { LayoutPrincipal } from './LayoutPrincipal'

/**
 * F2.15 — aviso de fim da sessão no layout: com `terminoDaSessao` (o "expira em" guardado quando o
 * `renovar-token` respondeu 401 no limite de 72 h), o LayoutPrincipal mostra um Aviso persistente do tipo
 * alerta "Sua sessão termina às HH:MM. Salve o que estiver fazendo e entre novamente antes desse horário."
 * (HH:MM no horário local, pt-BR). Sem `terminoDaSessao`, nenhum aviso.
 */
const TEXTO_INICIO = /Sua sessão termina às/

function renderizar(sessao: Partial<Sessao>, caminho = '/') {
  return render(
    <ProvedorSessaoFalso sessao={sessao}>
      <MemoryRouter initialEntries={[caminho]}>
        <Routes>
          <Route element={<LayoutPrincipal />}>
            <Route path="/" element={<p>Conteúdo do Início</p>} />
            <Route path="/tipos" element={<p>Conteúdo de Tipos</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ProvedorSessaoFalso>,
  )
}

const admin = () => acessoFalso({ perfil: 'admin', todasAsFiliais: true, filiais: FILIAIS })

describe('F2.15 — Renovação silenciosa da sessão: aviso de fim da sessão (LayoutPrincipal)', () => {
  it('sem terminoDaSessao não mostra o aviso', () => {
    renderizar({ acesso: admin(), terminoDaSessao: null })

    expect(screen.queryByText(TEXTO_INICIO)).not.toBeInTheDocument()
  })

  it('com terminoDaSessao mostra o aviso com o horário local HH:MM', () => {
    const expiraEm = new Date(2026, 10, 26, 14, 30, 0).toISOString()

    renderizar({ acesso: admin(), terminoDaSessao: expiraEm })

    expect(
      screen.getByText(
        'Sua sessão termina às 14:30. Salve o que estiver fazendo e entre novamente antes desse horário.',
      ),
    ).toBeInTheDocument()
  })

  it('o aviso é do tipo alerta', () => {
    const expiraEm = new Date(2026, 10, 26, 7, 5, 0).toISOString()

    renderizar({ acesso: admin(), terminoDaSessao: expiraEm })

    const aviso = screen.getByText(/Sua sessão termina às 07:05\./).closest('.aviso')
    expect(aviso).not.toBeNull()
    expect(aviso).toHaveClass('aviso--alerta')
  })

  it('o aviso aparece junto com o conteúdo da página (o layout continua)', () => {
    const expiraEm = new Date(2026, 10, 26, 14, 30, 0).toISOString()

    renderizar({ acesso: admin(), terminoDaSessao: expiraEm }, '/tipos')

    expect(screen.getByText(TEXTO_INICIO)).toBeInTheDocument()
    expect(screen.getByText('Conteúdo de Tipos')).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Abas' })).toBeInTheDocument()
  })
})
