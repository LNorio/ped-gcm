import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../services/sessao'
import { SessaoProvider, useSessao } from '../sessao/SessaoProvider'
import { FILIAIS_API, acessoApi, respostaJson, simularApi } from '../test/apiFalsa'
import { usuarioRapido } from '../test/usuario'
import { LayoutPrincipal } from './LayoutPrincipal'

/** Registra cada carga da página (como as abas fazem ao trocar a filial). */
const carregarPagina = vi.fn<(filial: string) => void>()

/** Página de exemplo que lê a filial da sessão e "recarrega" a cada troca, como as abas. */
function PaginaQueUsaFilial() {
  const { filialSelecionada } = useSessao()
  const texto =
    filialSelecionada === 'todas'
      ? 'Todas as filiais'
      : filialSelecionada === null
        ? 'Nenhuma'
        : `${filialSelecionada.codigo} - ${filialSelecionada.nome}`
  useEffect(() => {
    carregarPagina(texto)
  }, [texto])
  return <p>Filial de trabalho: {texto}</p>
}

function renderizar() {
  return render(
    <SessaoProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<LayoutPrincipal />}>
            <Route path="/" element={<PaginaQueUsaFilial />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SessaoProvider>,
  )
}

/**
 * F12.9 (RNF-05, item M7) — integração cabeçalho + sessão: a filial de trabalho só troca ao confirmar
 * (Enter ou clique). Decisão do usuário de 02/12/2026. As setas apenas destacam a opção no seletor do
 * cabeçalho: a filial da sessão não muda e a página não recarrega; Escape cancela.
 */
describe('F12.9 — Seletor de filial: troca só ao confirmar (integração: cabeçalho + sessão)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    carregarPagina.mockClear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  const seletor = () => within(screen.getByRole('banner')).getByRole('combobox', { name: 'Filial' })

  function seta(tecla: 'ArrowDown' | 'ArrowUp', novoValor: string) {
    const elemento = seletor()
    elemento.focus()
    fireEvent.keyDown(elemento, { key: tecla, code: tecla })
    fireEvent.change(elemento, { target: { value: novoValor } })
    fireEvent.keyUp(elemento, { key: tecla, code: tecla })
  }

  async function abrirComoAdmin() {
    simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })),
    })
    renderizar()
    expect(await screen.findByText('Filial de trabalho: Todas as filiais')).toBeInTheDocument()
    // O efeito da página roda depois da gravação do DOM: espera a carga de abertura antes de zerar o registro.
    await waitFor(() => expect(carregarPagina).toHaveBeenLastCalledWith('Todas as filiais'))
    carregarPagina.mockClear()
  }

  it('as setas destacam a filial no cabeçalho sem trocar a filial de trabalho nem recarregar a página', async () => {
    await abrirComoAdmin()

    seta('ArrowDown', '100')
    seta('ArrowDown', '101')
    seta('ArrowDown', '102')

    expect(seletor()).toHaveValue('102')
    expect(screen.getByText('Filial de trabalho: Todas as filiais')).toBeInTheDocument()
    expect(carregarPagina).not.toHaveBeenCalled()
  })

  it('Enter confirma: a filial de trabalho passa a ser a destacada e a página recarrega uma única vez', async () => {
    const user = usuarioRapido()
    await abrirComoAdmin()

    seta('ArrowDown', '100')
    seta('ArrowDown', '101')
    await user.keyboard('{Enter}')

    expect(await screen.findByText('Filial de trabalho: 101 - CAMPO GRANDE')).toBeInTheDocument()
    expect(seletor()).toHaveValue('101')
    await waitFor(() => expect(carregarPagina).toHaveBeenLastCalledWith('101 - CAMPO GRANDE'))
    expect(carregarPagina).toHaveBeenCalledTimes(1)
    expect(carregarPagina).toHaveBeenCalledWith('101 - CAMPO GRANDE')
  })

  it('Escape cancela: o cabeçalho volta a mostrar a filial de trabalho, que não muda', async () => {
    const user = usuarioRapido()
    await abrirComoAdmin()

    seta('ArrowDown', '100')
    seta('ArrowDown', '101')
    await user.keyboard('{Escape}')

    expect(seletor()).toHaveValue('todas')
    expect(screen.getByText('Filial de trabalho: Todas as filiais')).toBeInTheDocument()
    expect(carregarPagina).not.toHaveBeenCalled()
  })

  it('clique na lista continua trocando a filial na hora', async () => {
    const user = usuarioRapido()
    await abrirComoAdmin()

    await user.selectOptions(seletor(), '102')

    expect(screen.getByText('Filial de trabalho: 102 - DOURADOS')).toBeInTheDocument()
    expect(carregarPagina).toHaveBeenCalledTimes(1)
  })

  it('Preenchedor com várias filiais: as setas só destacam e o Enter confirma', async () => {
    const user = usuarioRapido()
    simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acessoApi({ perfil: 'preenchedor', filiais: [FILIAIS_API[1], FILIAIS_API[2]] })),
    })
    renderizar()
    expect(await screen.findByText('Filial de trabalho: 101 - CAMPO GRANDE')).toBeInTheDocument()
    await waitFor(() => expect(carregarPagina).toHaveBeenLastCalledWith('101 - CAMPO GRANDE'))
    carregarPagina.mockClear()

    seta('ArrowDown', '102')
    expect(screen.getByText('Filial de trabalho: 101 - CAMPO GRANDE')).toBeInTheDocument()
    expect(carregarPagina).not.toHaveBeenCalled()

    await user.keyboard('{Enter}')

    expect(await screen.findByText('Filial de trabalho: 102 - DOURADOS')).toBeInTheDocument()
    await waitFor(() => expect(carregarPagina).toHaveBeenLastCalledWith('102 - DOURADOS'))
    expect(carregarPagina).toHaveBeenCalledTimes(1)
  })
})
