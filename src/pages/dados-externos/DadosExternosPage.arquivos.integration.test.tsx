import { screen, waitFor, within } from '@testing-library/react'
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
  type RotaFalsa,
} from '../../test/apiFalsa'
import { TIPOS_DO_USUARIO_API } from '../../test/apontamentosFalsos'
import {
  ANEXOS_API,
  ROTULO_ARQUIVOS,
  TEXTO_SOLTAR_ARQUIVOS,
  arquivoFalso,
  formDataDaChamada,
  mensagemTipoNaoAceito,
  nomesEnviados,
  soltarArquivos,
} from '../../test/arquivosFalsos'
import {
  DADO_DEVOLUCOES_API,
  DADO_FATURAMENTO_API,
  dadosExternosApi,
  identificadoresApi,
  respostaCriacaoApi,
  rotaListarDadosExternos,
  tarefaBitrixCriadaApi,
  type DadoExternoApiFalso,
} from '../../test/dadosExternosFalsos'
import { TIPO_PDF, respostaArquivo, simularDownloads, simularUrlsDeObjeto } from '../../test/pdfFalsos'
import { escolherAcao, rotuloAcoesDadoExterno } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'

type Perfil = 'admin' | 'validador' | 'preenchedor'

const ROTA = '/api/ped/dados-externos-cadastro'
const NOME_FATURAMENTO = DADO_FATURAMENTO_API.nome

/**
 * F5.23 — Arquivos anexos no cadastro de dado externo (integração: /dados-externos), contrato proposto em
 * `docs/propostas-backend/PROPOSTA-anexos-dado-externo.md`; só a rede é simulada:
 * - cadastro do Admin e pedido à TI com arquivos: `POST` multipart com `dados` (corpo JSON de hoje) e `arquivos[]`;
 * - sem arquivos o `POST` continua em JSON;
 * - SVG não é aceito (alteração de 03/12/2026): é recusado com a mensagem de tipo e não vai no `POST`;
 * - erro do servidor (413, com ou sem `mensagem` no corpo) exibido no formulário, sem perder os arquivos escolhidos;
 * - listagem: dado com anexos mostra "Arquivos ({n})" para qualquer perfil, e o diálogo baixa cada arquivo
 *   (`GET .../{id}/anexos/{idAnexo}`), exibindo a mensagem do erro na falha.
 */
describe('F5.23 — Arquivos anexos do dado externo (integração: /dados-externos)', () => {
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

  function simularSessao(perfil: Perfil, rotas: Record<string, RotaFalsa> = {}, lista: DadoExternoApiFalso[] = dadosExternosApi()) {
    const acesso =
      perfil === 'preenchedor'
        ? acessoApi({ perfil, tipos: [TIPOS_DO_USUARIO_API[0]], 'todas as filiais': false, filiais: [FILIAIS_API[1]] })
        : acessoApi({ perfil, tipos: TIPOS_DO_USUARIO_API, 'todas as filiais': true, filiais: FILIAIS_API })
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      [`GET ${ROTA}`]: rotaListarDadosExternos(() => lista),
      [`GET ${ROTA}/identificadores`]: () => respostaJson(identificadoresApi()),
      ...rotas,
    })
  }

  const posts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'POST' && c.caminho === ROTA)

  describe('cadastro com arquivos', () => {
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

    async function preencher(user: Usuario, dialogo: HTMLElement, perfil: Perfil) {
      await colar(user, within(dialogo).getByRole('textbox', { name: 'Nome' }), 'Positivação por vendedor')
      await escolher(user, dialogo, 'Tipo', 'Comercial')
      await escolher(user, dialogo, 'Sistema de origem', 'Senior ERP (Sapiens)')
      await escolher(user, dialogo, 'Tipo de valor', 'Numeral')
      await escolher(user, dialogo, 'Referência', 'Filial')
      await escolher(user, dialogo, 'Coleta', 'Diária')
      await escolher(user, dialogo, 'Sentido do cálculo', 'Usar só o último valor')
      await colar(user, within(dialogo).getByRole('textbox', { name: 'Campo ou cálculo' }), 'Clientes positivados por vendedor')
      if (perfil === 'admin') await colar(user, within(dialogo).getByLabelText('Identificador da consulta'), 'POSITIVACAO')
      else await colar(user, within(dialogo).getByRole('textbox', { name: 'Observação para a TI' }), 'Ver o layout anexo.')
    }

    it('Admin: POST multipart com "dados" (o corpo JSON de hoje) e um "arquivos[]" por arquivo → diálogo fecha e "Dado externo cadastrado."', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao('admin', {
        [`POST ${ROTA}`]: () => respostaJson(respostaCriacaoApi(DADO_FATURAMENTO_API), 201),
      })
      const dialogo = await abrirCadastro(user)
      await preencher(user, dialogo, 'admin')

      await user.upload(within(dialogo).getByLabelText(ROTULO_ARQUIVOS), [arquivoFalso('layout.pdf'), arquivoFalso('tela.png')])
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

      expect(await screen.findByText('Dado externo cadastrado.')).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: 'Novo dado externo' })).not.toBeInTheDocument()
      const formulario = formDataDaChamada(posts(chamadas)[0])
      expect(JSON.parse(String(formulario.get('dados')))).toMatchObject({
        nome: 'Positivação por vendedor',
        identificador: 'POSITIVACAO',
        'campo calculo': 'Clientes positivados por vendedor',
        observacao: null,
      })
      expect(nomesEnviados(formulario)).toEqual(['layout.pdf', 'tela.png'])
    })

    it('Preenchedor: o pedido à TI com arquivo vai em multipart, com a observação em "dados", e mostra "Pedido enviado à TI"', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao('preenchedor', {
        [`POST ${ROTA}`]: () =>
          respostaJson(respostaCriacaoApi(DADO_DEVOLUCOES_API, tarefaBitrixCriadaApi('[PED] Construir dado externo: Positivação por vendedor')), 201),
      })
      const dialogo = await abrirCadastro(user)
      await preencher(user, dialogo, 'preenchedor')

      await user.upload(within(dialogo).getByLabelText(ROTULO_ARQUIVOS), [arquivoFalso('layout.jpeg')])
      await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

      expect(await screen.findByRole('dialog', { name: 'Pedido enviado à TI' })).toBeInTheDocument()
      const formulario = formDataDaChamada(posts(chamadas)[0])
      expect(JSON.parse(String(formulario.get('dados')))).toMatchObject({ identificador: null, observacao: 'Ver o layout anexo.' })
      expect(nomesEnviados(formulario)).toEqual(['layout.jpeg'])
    })

    it('Admin: um SVG solto junto com um PDF é recusado com a mensagem de tipo e só o PDF vai no POST multipart', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao('admin', {
        [`POST ${ROTA}`]: () => respostaJson(respostaCriacaoApi(DADO_FATURAMENTO_API), 201),
      })
      const dialogo = await abrirCadastro(user)
      await preencher(user, dialogo, 'admin')

      soltarArquivos(within(dialogo).getByText(TEXTO_SOLTAR_ARQUIVOS), [arquivoFalso('logo.SVG'), arquivoFalso('layout.pdf')])

      expect(within(dialogo).getByRole('alert')).toHaveTextContent(mensagemTipoNaoAceito('logo.SVG'))
      expect(within(dialogo).queryByRole('button', { name: 'Remover logo.SVG' })).not.toBeInTheDocument()
      expect(within(dialogo).getByRole('button', { name: 'Remover layout.pdf' })).toBeInTheDocument()

      await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

      expect(await screen.findByText('Dado externo cadastrado.')).toBeInTheDocument()
      expect(nomesEnviados(formDataDaChamada(posts(chamadas)[0]))).toEqual(['layout.pdf'])
    })

    it('Admin sem arquivos: o POST continua em JSON, sem chave de arquivos', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao('admin', {
        [`POST ${ROTA}`]: () => respostaJson(respostaCriacaoApi(DADO_FATURAMENTO_API), 201),
      })
      const dialogo = await abrirCadastro(user)
      await preencher(user, dialogo, 'admin')

      await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

      await screen.findByText('Dado externo cadastrado.')
      const corpo = corpoDaChamada(posts(chamadas)[0]) as Record<string, unknown>
      expect(corpo).toMatchObject({ nome: 'Positivação por vendedor', identificador: 'POSITIVACAO' })
      expect(Object.keys(corpo).some((chave) => chave.startsWith('arquivo'))).toBe(false)
    })

    it.each([
      ['com "mensagem" em JSON', () => respostaErro(413, 'O arquivo layout.pdf passa do limite de 20 MB.'), 'O arquivo layout.pdf passa do limite de 20 MB.'],
      [
        'sem "mensagem" (página HTML do servidor web)',
        () => new Response('<html><body>413 Request Entity Too Large</body></html>', { status: 413, headers: { 'Content-Type': 'text/html' } }),
        'Os arquivos enviados passam do limite aceito pelo servidor.',
      ],
    ])('413 do servidor %s: a mensagem aparece no formulário, que continua aberto com os arquivos escolhidos', async (_caso, resposta, mensagem) => {
      const user = usuarioRapido()
      simularSessao('admin', { [`POST ${ROTA}`]: resposta })
      const dialogo = await abrirCadastro(user)
      await preencher(user, dialogo, 'admin')
      await user.upload(within(dialogo).getByLabelText(ROTULO_ARQUIVOS), [arquivoFalso('layout.pdf')])

      await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))

      expect(await within(dialogo).findByRole('alert')).toHaveTextContent(mensagem)
      expect(screen.getByRole('dialog', { name: 'Novo dado externo' })).toBeInTheDocument()
      expect(within(dialogo).getByRole('button', { name: 'Remover layout.pdf' })).toBeInTheDocument()
      expect(within(dialogo).getByRole('button', { name: 'Salvar' })).toBeEnabled()
    })
  })

  describe('listagem com anexos', () => {
    const listaComAnexos = (): DadoExternoApiFalso[] =>
      dadosExternosApi().map((dado) => (dado.id === DADO_FATURAMENTO_API.id ? ({ ...dado, anexos: ANEXOS_API } as DadoExternoApiFalso) : dado))

    async function abrirArquivos(user: Usuario) {
      renderizarApp('/dados-externos')
      await screen.findByRole('table', { name: 'Dados externos' })
      await escolherAcao(user, rotuloAcoesDadoExterno(NOME_FATURAMENTO), 'Arquivos (2)')
      return screen.getByRole('dialog', { name: `Arquivos de ${NOME_FATURAMENTO}` })
    }

    it('Validador: "Arquivos (2)" abre a lista e "Baixar layout.pdf" baixa o arquivo pelo GET .../{id}/anexos/{idAnexo}', async () => {
      const user = usuarioRapido()
      simularUrlsDeObjeto()
      const downloads = simularDownloads()
      const chamadas = simularSessao(
        'validador',
        { [`GET ${ROTA}/${DADO_FATURAMENTO_API.id}/anexos/7`]: () => respostaArquivo('%PDF-1.4 layout', TIPO_PDF, 'layout.pdf') },
        listaComAnexos(),
      )
      const dialogo = await abrirArquivos(user)

      await user.click(within(dialogo).getByRole('button', { name: 'Baixar layout.pdf' }))

      await waitFor(() => expect(downloads).toHaveLength(1))
      expect(downloads[0].nome).toBe('layout.pdf')
      expect(chamadas.some((c) => c.metodo === 'GET' && c.caminho === `${ROTA}/${DADO_FATURAMENTO_API.id}/anexos/7`)).toBe(true)
    })

    it('Preenchedor: falha de rede no download mostra "Não foi possível conectar ao servidor." no diálogo; dados sem anexos não têm a ação', async () => {
      const user = usuarioRapido()
      simularUrlsDeObjeto()
      const downloads = simularDownloads()
      simularSessao(
        'preenchedor',
        {
          [`GET ${ROTA}/${DADO_FATURAMENTO_API.id}/anexos/8`]: () => {
            throw new TypeError('Failed to fetch')
          },
        },
        listaComAnexos(),
      )
      const dialogo = await abrirArquivos(user)

      await user.click(within(dialogo).getByRole('button', { name: 'Baixar tela-sistema.png' }))

      expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Não foi possível conectar ao servidor.')
      expect(downloads).toHaveLength(0)

      await user.click(within(dialogo).getByRole('button', { name: 'Fechar' }))
      await user.click(screen.getByRole('button', { name: rotuloAcoesDadoExterno(DADO_DEVOLUCOES_API.nome) }))
      expect(within(screen.getByRole('menu')).queryByRole('menuitem', { name: /^Arquivos/ })).not.toBeInTheDocument()
    })
  })
})
