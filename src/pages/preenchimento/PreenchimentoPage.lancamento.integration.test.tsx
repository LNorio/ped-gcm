import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { corpoDaChamada, respostaErro, respostaJson } from '../../test/apiFalsa'
import {
  APONTAMENTO_INADIMPLENCIA_API,
  APONTAMENTO_VISITAS_API,
  APONTAMENTO_VITRINE_API,
  telaPreenchimentoApi,
  type ApontamentoPreenchimentoApiFalso,
} from '../../test/preenchimentoFalsos'
import {
  APONTAMENTO_PEDIDOS_API,
  ROTA_PREENCHIMENTO,
  getsDe,
  putsPreenchimento,
  simularSessaoPreenchimento,
  telaComPedidosApi,
  type OpcoesSessaoPreenchimento,
  type PerfilPreenchimento,
} from '../../test/preenchimentoTelaFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import { colar, usuarioRapido } from '../../test/usuario'

/**
 * Lançamento em lote na aba Preenchimento (F9.6 — RF-66, RF-67, RNF-03). Fluxo completo com a rede
 * simulada (tela com dois pendentes: "Vitrine montada" Booleano e "Pedidos digitados" Numeral):
 * - o usuário informa os valores (Sim/Não; número com vírgula decimal, não negativo) e "Salvar
 *   lançamentos" (desabilitado enquanto nenhum valor foi informado) envia num único `PUT` os itens dos
 *   apontamentos ainda sem valor, com os valores já convertidos, na ordem da tela;
 * - valores inválidos ou negativos aparecem na linha do apontamento e nada é enviado;
 * - no sucesso, a notificação informa os lançados e a tela recarrega (os lançados passam a "Preenchido");
 * - na recusa (tudo ou nada), os erros por item aparecem na linha de cada apontamento, a mensagem geral
 *   aparece junto do botão, os valores digitados continuam e a tela não recarrega;
 * - subabas por tipo (alteração de 13/11/2026): os valores digitados continuam ao trocar de aba e são
 *   enviados mesmo os de abas não visíveis; um erro (local ou da API) num apontamento de outra aba
 *   seleciona a aba dele e leva o foco ao campo; a recarga depois de salvar mantém a aba.
 * Relógio fixo em 13/11/2026 (só `Date`).
 */
describe('F9.6 — Lançamento em lote (integração: /preenchimento)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 13, 12, 0, 0))
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  const linha = (nome: string) => screen.getByRole('article', { name: nome })
  const salvar = () => screen.getByRole('button', { name: 'Salvar lançamentos' })
  const campoPedidos = () => within(linha('Pedidos digitados')).getByRole('textbox', { name: 'Valor de Pedidos digitados' })
  const aba = (tipo: string) =>
    within(screen.getByRole('tablist', { name: 'Tipos de apontamento' })).getByRole('tab', { name: (nome) => nome.startsWith(tipo) })

  async function abrirTela(perfil: PerfilPreenchimento = 'preenchedor', opcoes: OpcoesSessaoPreenchimento = {}) {
    const sessao = simularSessaoPreenchimento(fetchFalso, perfil, { tela: telaComPedidosApi(), ...opcoes })
    renderizarApp('/preenchimento')
    await screen.findByRole('article', { name: 'Pedidos digitados' })
    return sessao
  }

  const sim = () => within(linha('Vitrine montada')).getByRole('button', { name: 'Sim' })

  it('"Salvar lançamentos" começa desabilitado, habilita com um valor e volta a desabilitar ao desmarcar o booleano', async () => {
    const user = usuarioRapido()
    await abrirTela()

    expect(salvar()).toBeDisabled()
    await user.click(sim())
    expect(salvar()).toBeEnabled()
    expect(sim()).toHaveAttribute('aria-pressed', 'true')
    // Revisão da F9 em 13/11/2026: clicar de novo na opção marcada desmarca o booleano.
    await user.click(sim())
    expect(sim()).toHaveAttribute('aria-pressed', 'false')
    expect(within(linha('Vitrine montada')).getByRole('button', { name: 'Não' })).toHaveAttribute('aria-pressed', 'false')
    expect(salvar()).toBeDisabled()
  })

  it('negativo e ponto decimal dão erro na linha sem PUT', async () => {
    const user = usuarioRapido()
    const { chamadas } = await abrirTela()

    await colar(user, campoPedidos(), '-5')
    await user.click(sim())
    await user.click(salvar())
    expect(await within(linha('Pedidos digitados')).findByRole('alert')).toHaveTextContent('O valor não pode ser negativo.')

    await user.clear(campoPedidos())
    await colar(user, campoPedidos(), '12.5')
    await user.click(salvar())
    await waitFor(() =>
      expect(within(linha('Pedidos digitados')).getByRole('alert')).toHaveTextContent('Informe um número válido, com vírgula decimal (ex.: 1.234,56).'),
    )
    expect(putsPreenchimento(chamadas)).toHaveLength(0)
  })

  it('o lote válido vai num único PUT (true e 1234,5, na ordem da tela), notifica, recarrega e os lançados viram "Preenchido"', async () => {
    const user = usuarioRapido()
    const { chamadas } = await abrirTela()
    const telasAntes = getsDe(chamadas, ROTA_PREENCHIMENTO).length

    await colar(user, campoPedidos(), '1.234,5')
    await user.click(sim())
    await user.click(salvar())

    await waitFor(() => expect(putsPreenchimento(chamadas)).toHaveLength(1))
    expect(corpoDaChamada(putsPreenchimento(chamadas)[0])).toEqual({
      filial: '101',
      'mes de referencia': '2026-10-01',
      itens: [
        { 'id apontamento': 7, valor: true },
        { 'id apontamento': 11, valor: 1234.5 },
      ],
    })
    expect(await screen.findByText('2 lançamentos salvos.')).toBeInTheDocument()
    await waitFor(() => expect(getsDe(chamadas, ROTA_PREENCHIMENTO)).toHaveLength(telasAntes + 1))
    await waitFor(() => expect(within(linha('Pedidos digitados')).getByText('Preenchido')).toBeInTheDocument())
    expect(within(linha('Pedidos digitados')).getByText('1.234,50')).toBeInTheDocument()
    expect(within(linha('Pedidos digitados')).queryByRole('textbox')).not.toBeInTheDocument()
    expect(within(linha('Vitrine montada')).getByText('Preenchido')).toBeInTheDocument()
    expect(within(linha('Vitrine montada')).getByText('Sim')).toBeInTheDocument()
    expect(within(linha('Vitrine montada')).getByRole('button', { name: /^Corrigir\b/ })).toBeInTheDocument()
  })

  it('só os apontamentos com valor entram no lote: o zero vai e o booleano desmarcado sai ("1 lançamento salvo.")', async () => {
    const user = usuarioRapido()
    const { chamadas } = await abrirTela()
    const nao = () => within(linha('Vitrine montada')).getByRole('button', { name: 'Não' })

    await colar(user, campoPedidos(), '0')
    await user.click(nao())
    await user.click(nao())
    await user.click(salvar())

    await waitFor(() => expect(putsPreenchimento(chamadas)).toHaveLength(1))
    expect(corpoDaChamada(putsPreenchimento(chamadas)[0])).toEqual(expect.objectContaining({ itens: [{ 'id apontamento': 11, valor: 0 }] }))
    expect(await screen.findByText('1 lançamento salvo.')).toBeInTheDocument()
  })

  it('recusas mantêm os valores e não recarregam: 400 com erros por item (erro na linha e mensagem geral), 403 sem erros por item (mensagem da API) e falha de rede', async () => {
    const user = usuarioRapido()
    let tentativas = 0
    const { chamadas } = await abrirTela('preenchedor', {
      respostaPut: () => {
        tentativas += 1
        if (tentativas === 1) {
          return respostaJson(
            { mensagem: 'Lote recusado: nenhum item foi gravado.', erros: [{ 'id apontamento': 11, mensagem: 'Apontamento desativado.' }] },
            400,
          )
        }
        if (tentativas === 2) return respostaErro(403, 'Você não tem acesso a este tipo de apontamento.')
        throw new TypeError('Failed to fetch')
      },
    })
    const telasAntes = getsDe(chamadas, ROTA_PREENCHIMENTO).length

    await colar(user, campoPedidos(), '10')
    await user.click(within(linha('Vitrine montada')).getByRole('button', { name: 'Sim' }))
    await user.click(salvar())

    expect(await within(linha('Pedidos digitados')).findByText('Apontamento desativado.')).toBeInTheDocument()
    expect(screen.getByText('Lote recusado: nenhum item foi gravado.')).toBeInTheDocument()
    expect(within(linha('Vitrine montada')).queryByRole('alert')).not.toBeInTheDocument()
    expect(campoPedidos()).toHaveValue('10')
    expect(within(linha('Vitrine montada')).getByRole('button', { name: 'Sim' })).toHaveAttribute('aria-pressed', 'true')
    expect(getsDe(chamadas, ROTA_PREENCHIMENTO)).toHaveLength(telasAntes)
    expect(screen.queryByText(/lançamentos? salvos?\./)).not.toBeInTheDocument()

    await user.click(salvar())
    expect(await screen.findByText('Você não tem acesso a este tipo de apontamento.')).toBeInTheDocument()
    expect(campoPedidos()).toHaveValue('10')

    await user.click(salvar())
    expect(await screen.findByText('Não foi possível conectar ao servidor.')).toBeInTheDocument()
    expect(campoPedidos()).toHaveValue('10')
    expect(getsDe(chamadas, ROTA_PREENCHIMENTO)).toHaveLength(telasAntes)
  })

  // Revisão da F9 em 13/11/2026: erro local num apontamento escondido pela busca.
  it('busca: erro num apontamento oculto limpa a busca, volta às abas na aba dele, exibe o erro e leva o foco ao campo; o rascunho válido escondido pela busca continua no lote', async () => {
    const user = usuarioRapido()
    const { chamadas } = await abrirTela()
    const busca = () => screen.getByRole('searchbox', { name: 'Buscar apontamento ou indicador' })

    await colar(user, campoPedidos(), '-5')
    await colar(user, busca(), 'Vitrine')
    expect(screen.queryByRole('article', { name: 'Pedidos digitados' })).not.toBeInTheDocument()

    await user.click(salvar())

    expect(await within(linha('Pedidos digitados')).findByRole('alert')).toHaveTextContent('O valor não pode ser negativo.')
    expect(busca()).toHaveValue('')
    expect(aba('Comercial')).toHaveAttribute('aria-selected', 'true')
    expect(aba('Financeiro')).toBeInTheDocument()
    expect(linha('Visitas a clientes')).toBeInTheDocument()
    expect(linha('Vitrine montada')).toBeInTheDocument()
    await waitFor(() => expect(campoPedidos()).toHaveFocus())
    expect(campoPedidos()).toHaveValue('-5')
    expect(putsPreenchimento(chamadas)).toHaveLength(0)

    await user.clear(campoPedidos())
    await colar(user, campoPedidos(), '7')
    await colar(user, busca(), 'Vitrine')
    await user.click(within(linha('Vitrine montada')).getByRole('button', { name: 'Sim' }))
    await user.click(salvar())

    await waitFor(() => expect(putsPreenchimento(chamadas)).toHaveLength(1))
    expect(corpoDaChamada(putsPreenchimento(chamadas)[0])).toEqual(
      expect.objectContaining({
        itens: [
          { 'id apontamento': 7, valor: true },
          { 'id apontamento': 11, valor: 7 },
        ],
      }),
    )
  })

  // Alteração de 13/11/2026: apontamentos em subabas por tipo, como no protótipo. Tela com um pendente
  // em cada aba: "Pedidos digitados" (Comercial) e "Títulos renegociados" (Financeiro, id 12).
  describe('subabas por tipo: rascunhos e erros em outra aba', () => {
    const RENEGOCIADOS_API: ApontamentoPreenchimentoApiFalso = { ...APONTAMENTO_PEDIDOS_API, id: 12, nome: 'Títulos renegociados' }
    const telaComPendenteEmCadaAba = () =>
      telaPreenchimentoApi({
        progresso: { preenchidos: 2, total: 5 },
        tipos: [
          { id: 1, nome: 'Comercial', quantidade: 3, apontamentos: [APONTAMENTO_VISITAS_API, APONTAMENTO_VITRINE_API, APONTAMENTO_PEDIDOS_API] },
          { id: 2, nome: 'Financeiro', quantidade: 2, apontamentos: [APONTAMENTO_INADIMPLENCIA_API, RENEGOCIADOS_API] },
        ],
      })
    const campoRenegociados = () =>
      within(linha('Títulos renegociados')).getByRole('textbox', { name: 'Valor de Títulos renegociados' })

    it('valor só em outra aba habilita o salvar; os valores continuam ao trocar de aba; erro de validação em outra aba seleciona a aba e leva o foco ao campo; o lote leva também os valores de abas não visíveis, na ordem da tela, e a recarga mantém a aba', async () => {
      const user = usuarioRapido()
      const { chamadas } = await abrirTela('preenchedor', { tela: telaComPendenteEmCadaAba() })
      const telasAntes = getsDe(chamadas, ROTA_PREENCHIMENTO).length

      await user.click(aba('Financeiro'))
      await colar(user, campoRenegociados(), '-5')
      await user.click(aba('Comercial'))
      expect(salvar()).toBeEnabled()

      await colar(user, campoPedidos(), '7')
      await user.click(aba('Financeiro'))
      expect(campoRenegociados()).toHaveValue('-5')
      await user.click(aba('Comercial'))
      expect(campoPedidos()).toHaveValue('7')

      await user.click(salvar())

      expect(await within(linha('Títulos renegociados')).findByRole('alert')).toHaveTextContent('O valor não pode ser negativo.')
      expect(aba('Financeiro')).toHaveAttribute('aria-selected', 'true')
      await waitFor(() => expect(campoRenegociados()).toHaveFocus())
      expect(campoRenegociados()).toHaveValue('-5')
      expect(putsPreenchimento(chamadas)).toHaveLength(0)

      await user.clear(campoRenegociados())
      await colar(user, campoRenegociados(), '3,5')
      expect(screen.queryByRole('article', { name: 'Pedidos digitados' })).not.toBeInTheDocument()
      await user.click(salvar())

      await waitFor(() => expect(putsPreenchimento(chamadas)).toHaveLength(1))
      expect(corpoDaChamada(putsPreenchimento(chamadas)[0])).toEqual({
        filial: '101',
        'mes de referencia': '2026-10-01',
        itens: [
          { 'id apontamento': 11, valor: 7 },
          { 'id apontamento': 12, valor: 3.5 },
        ],
      })
      expect(await screen.findByText('2 lançamentos salvos.')).toBeInTheDocument()
      await waitFor(() => expect(getsDe(chamadas, ROTA_PREENCHIMENTO)).toHaveLength(telasAntes + 1))
      await waitFor(() => expect(within(linha('Títulos renegociados')).getByText('Preenchido')).toBeInTheDocument())
      expect(aba('Financeiro')).toHaveAttribute('aria-selected', 'true')
    })

    it('recusa da API num apontamento de outra aba: a aba dele é selecionada, o erro aparece e o foco vai ao campo', async () => {
      const user = usuarioRapido()
      const { chamadas } = await abrirTela('preenchedor', {
        tela: telaComPendenteEmCadaAba(),
        respostaPut: () =>
          respostaJson(
            { mensagem: 'Lote recusado: nenhum item foi gravado.', erros: [{ 'id apontamento': 12, mensagem: 'Apontamento desativado.' }] },
            400,
          ),
      })
      const telasAntes = getsDe(chamadas, ROTA_PREENCHIMENTO).length

      await user.click(aba('Financeiro'))
      await colar(user, campoRenegociados(), '3')
      await user.click(aba('Comercial'))
      await colar(user, campoPedidos(), '7')
      await user.click(salvar())

      expect(await within(linha('Títulos renegociados')).findByText('Apontamento desativado.')).toBeInTheDocument()
      expect(aba('Financeiro')).toHaveAttribute('aria-selected', 'true')
      await waitFor(() => expect(campoRenegociados()).toHaveFocus())
      expect(screen.getByText('Lote recusado: nenhum item foi gravado.')).toBeInTheDocument()
      expect(campoRenegociados()).toHaveValue('3')
      await user.click(aba('Comercial'))
      expect(campoPedidos()).toHaveValue('7')
      expect(getsDe(chamadas, ROTA_PREENCHIMENTO)).toHaveLength(telasAntes)
    })
  })

  it('Admin: o lote vai com a filial escolhida no cabeçalho (102)', async () => {
    const user = usuarioRapido()
    const { chamadas } = simularSessaoPreenchimento(fetchFalso, 'admin', { tela: telaComPedidosApi() })
    renderizarApp('/preenchimento')
    await user.selectOptions(await within(await screen.findByRole('banner')).findByRole('combobox', { name: 'Filial' }), '102')
    await screen.findByRole('article', { name: 'Pedidos digitados' })

    await colar(user, campoPedidos(), '3')
    await user.click(salvar())

    await waitFor(() => expect(putsPreenchimento(chamadas)).toHaveLength(1))
    expect(corpoDaChamada(putsPreenchimento(chamadas)[0])).toEqual(expect.objectContaining({ filial: '102', 'mes de referencia': '2026-10-01' }))
  })
})
