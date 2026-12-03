import { screen, waitFor, within } from '@testing-library/react'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import {
  FILIAIS_API,
  acessoApi,
  corpoDaChamada,
  respostaErro,
  respostaJson,
  simularApi,
  type ChamadaRegistrada,
} from '../../test/apiFalsa'
import { TIPOS_DO_USUARIO_API } from '../../test/apontamentosFalsos'
import {
  DADO_FATURAMENTO_API,
  dadosExternosApi,
  identificadoresApi,
  respostaCriacaoApi,
  rotaListarDadosExternos,
  type DadoExternoApiFalso,
} from '../../test/dadosExternosFalsos'
import { renderizarApp } from '../../test/renderizarApp'

const ROTA = '/api/ped/dados-externos-cadastro'

describe('F5.5 — Cadastro de dado externo pelo Admin (integração: /dados-externos)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  /**
   * `respostaCriacao`: corpo do POST (padrão: { "dado externo", tarefa: null }). O novo dado é
   * gravado na lista da API falsa em qualquer caso, como faz a API.
   */
  function simularAdmin(opcoes: { respostaCriacao?: (criado: DadoExternoApiFalso) => Response } = {}) {
    const acesso = acessoApi({ perfil: 'admin', nome: 'Beltrano', tipos: TIPOS_DO_USUARIO_API, 'todas as filiais': true, filiais: FILIAIS_API })
    let lista = dadosExternosApi()
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      [`GET ${ROTA}`]: rotaListarDadosExternos(() => lista),
      // Rota mantida só para detectar a chamada: o cadastro não deve mais consultá-la (alteração de 03/12/2026).
      [`GET ${ROTA}/identificadores`]: () => respostaJson(identificadoresApi()),
      [`POST ${ROTA}`]: (init) => {
        const corpo = JSON.parse(String(init?.body)) as { nome: string; identificador: string; 'campo calculo': string | null }
        const criado: DadoExternoApiFalso = {
          ...DADO_FATURAMENTO_API,
          id: 20,
          nome: corpo.nome,
          identificador: corpo.identificador,
          'campo calculo': corpo['campo calculo'],
          'cadastrado em': '2026-11-04 10:00:00',
          'cadastrado por': 'Beltrano',
        }
        lista = [...lista, criado]
        return opcoes.respostaCriacao ? opcoes.respostaCriacao(criado) : respostaJson(respostaCriacaoApi(criado, null), 201)
      },
    })
  }

  const posts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'POST' && c.caminho === ROTA)
  const getsLista = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === ROTA)
  const getsAcesso = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/acesso')
  const getsIdentificadores = (chamadas: ChamadaRegistrada[]) =>
    chamadas.filter((c) => c.metodo === 'GET' && c.caminho === `${ROTA}/identificadores`)

  async function abrirCadastro(user: Usuario) {
    renderizarApp('/dados-externos')
    await screen.findByRole('table', { name: 'Dados externos' })
    await user.click(screen.getByRole('button', { name: 'Novo dado externo' }))
    return screen.getByRole('dialog', { name: 'Novo dado externo' })
  }

  async function escolher(user: Usuario, dialogo: HTMLElement, campo: string, rotulo: string) {
    const select = within(dialogo).getByRole('combobox', { name: campo })
    await user.selectOptions(select, within(select).getByRole('option', { name: rotulo }))
  }

  const campoCalculo = (dialogo: HTMLElement) => within(dialogo).getByRole('textbox', { name: 'Campo ou cálculo' })

  /** Preenche os campos comuns e, salvo `comCampoCalculo: false`, o "Campo ou cálculo" (com espaços nas pontas). */
  async function preencherComuns(user: Usuario, dialogo: HTMLElement, { comCampoCalculo = true }: { comCampoCalculo?: boolean } = {}) {
    await colar(user, within(dialogo).getByRole('textbox', { name: 'Nome' }), 'Novos clientes')
    await escolher(user, dialogo, 'Tipo', 'Comercial')
    await escolher(user, dialogo, 'Sistema de origem', 'Senior ERP (Sapiens)')
    await escolher(user, dialogo, 'Tipo de valor', 'Numeral')
    await escolher(user, dialogo, 'Referência', 'Filial')
    await escolher(user, dialogo, 'Coleta', 'Data específica do mês')
    await user.type(within(dialogo).getByRole('spinbutton', { name: 'Dia' }), '10')
    await escolher(user, dialogo, 'Sentido do cálculo', 'Somar')
    await escolher(user, dialogo, 'Janela retroativa', '2 meses')
    if (comCampoCalculo) await colar(user, campoCalculo(dialogo), '  Clientes com a primeira compra no mês.  ')
  }

  /*
   * As validações do formulário (campo ou cálculo vazio, identificador limpo ao colar e ao digitar) ficam no unitário FormularioDadoExterno.admin.test.tsx; o POST 2xx sem o dado
   * (inclusive 201 vazio), no hook (useDadosExternos.cadastro.test.tsx). Aqui ficam os fluxos com a API.
   */

  it('Admin vê a variante Admin (Identificador da consulta e Campo ou cálculo obrigatórios, sem Observação para a TI nem o aviso de tarefa), sem o grupo "Identificadores existentes" e sem consultar GET .../identificadores', async () => {
    const user = usuarioRapido()
    const chamadas = simularAdmin()
    renderizarApp('/dados-externos')
    await screen.findByRole('table', { name: 'Dados externos' })
    const acessosAntes = getsAcesso(chamadas).length
    await user.click(screen.getByRole('button', { name: 'Novo dado externo' }))
    const dialogo = screen.getByRole('dialog', { name: 'Novo dado externo' })

    expect(within(dialogo).getByLabelText('Identificador da consulta')).toHaveAttribute('aria-required', 'true')
    expect(campoCalculo(dialogo)).toHaveAttribute('aria-required', 'true')
    expect(within(dialogo).queryByLabelText('Observação para a TI')).not.toBeInTheDocument()
    expect(within(dialogo).queryByText('Ao salvar, será aberta uma tarefa para a equipe de TI.')).not.toBeInTheDocument()
    // A releitura do acesso (F5.4) é disparada na mesma abertura: depois dela, a página já teria pedido os identificadores.
    await waitFor(() => expect(getsAcesso(chamadas).length).toBeGreaterThan(acessosAntes))
    expect(getsIdentificadores(chamadas)).toHaveLength(0)
    expect(within(dialogo).queryByRole('group', { name: 'Identificadores existentes' })).not.toBeInTheDocument()
    expect(within(dialogo).queryByRole('button', { name: /usado por \d+ dados?$/ })).not.toBeInTheDocument()
  })

  it('cadastra: POST com identificador em maiúsculas e campo ou cálculo sem espaços nas pontas → diálogo fecha, "Dado externo cadastrado." e o novo dado aparece Ativo', async () => {
    const user = usuarioRapido()
    const chamadas = simularAdmin()
    const dialogo = await abrirCadastro(user)
    await preencherComuns(user, dialogo)
    await user.type(within(dialogo).getByLabelText('Identificador da consulta'), 'novos_clientes')

    await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

    const notificacao = await screen.findByText('Dado externo cadastrado.')
    expect(notificacao.closest('[role="status"]')).not.toBeNull()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(posts(chamadas)).toHaveLength(1)
    expect(corpoDaChamada(posts(chamadas)[0])).toEqual({
      nome: 'Novos clientes',
      'id tipo': 1,
      'sistema de origem': 'senior_erp',
      'tipo de valor': 'numeral',
      referencia: 'filial',
      coleta: 'dia do mes',
      'dia da coleta': 10,
      'sentido do calculo': 'soma',
      'janela retroativa': 2,
      comentarios: null,
      'campo calculo': 'Clientes com a primeira compra no mês.',
      identificador: 'NOVOS_CLIENTES',
      observacao: null,
    })
    await waitFor(() => expect(getsLista(chamadas)).toHaveLength(2))
    const linha = (await screen.findByText('Novos clientes')).closest('tr')!
    expect(within(linha).getByText('Ativo')).toBeInTheDocument()
    expect(within(linha).getByText('NOVOS_CLIENTES')).toBeInTheDocument()
    expect(getsIdentificadores(chamadas)).toHaveLength(0)
  })

  it('POST 2xx só com { mensagem: "dado externo cadastrado" } (sem o dado): diálogo fecha, "Dado externo cadastrado.", sem alerta de erro e o novo dado aparece na lista recarregada', async () => {
    const user = usuarioRapido()
    const chamadas = simularAdmin({ respostaCriacao: () => respostaJson({ mensagem: 'dado externo cadastrado' }, 201) })
    const dialogo = await abrirCadastro(user)
    await preencherComuns(user, dialogo)
    await user.type(within(dialogo).getByLabelText('Identificador da consulta'), 'novos_clientes')

    await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

    const notificacao = await screen.findByText('Dado externo cadastrado.')
    expect(notificacao.closest('[role="status"]')).not.toBeNull()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(posts(chamadas)).toHaveLength(1)
    await waitFor(() => expect(getsLista(chamadas)).toHaveLength(2))
    const linha = (await screen.findByText('Novos clientes')).closest('tr')!
    expect(within(linha).getByText('Ativo')).toBeInTheDocument()
    expect(within(linha).getByText('NOVOS_CLIENTES')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Resposta inválida do servidor.')).not.toBeInTheDocument()
  })

  it('400 da API com a regra do identificador: a mensagem aparece no formulário, que continua aberto com os dados, sem notificação', async () => {
    const mensagem = 'o identificador so aceita letras sem acento, numeros, _ , - e . (sem espacos)'
    const user = usuarioRapido()
    simularAdmin({ respostaCriacao: () => respostaErro(400, mensagem) })
    const dialogo = await abrirCadastro(user)
    await preencherComuns(user, dialogo)
    await user.type(within(dialogo).getByLabelText('Identificador da consulta'), 'novos.clientes-2')

    await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

    expect(await within(dialogo).findByRole('alert')).toHaveTextContent(mensagem)
    expect(screen.getByRole('dialog', { name: 'Novo dado externo' })).toBeInTheDocument()
    expect(within(dialogo).getByLabelText('Identificador da consulta')).toHaveValue('NOVOS.CLIENTES-2')
    expect(within(dialogo).getByRole('button', { name: 'Salvar' })).toBeEnabled()
    expect(screen.queryByText('Dado externo cadastrado.')).not.toBeInTheDocument()
  })
})
