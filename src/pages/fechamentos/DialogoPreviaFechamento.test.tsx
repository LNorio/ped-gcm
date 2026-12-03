import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, definirToken } from '../../services/sessao'
import type { PreviaFechamento } from '../../types/dominio'
import { respostaErro, respostaJson, simularApi, type ChamadaRegistrada, type RotaFalsa } from '../../test/apiFalsa'
import {
  FECHAMENTO_COMERCIAL_API,
  FECHAMENTO_GERENTES_API,
  FECHAMENTO_VENDEDORES_API,
  MENSAGEM_DASHBOARD_NAO_ATIVO,
  MOTIVO_SEM_FAIXA,
  previaComercialApi,
  type PreviaFechamentoApiFalsa,
} from '../../test/fechamentosFalsos'
import {
  TIPO_PDF,
  conteudoPdfPrevia,
  nomePdfPrevia,
  respostaArquivo,
  simularUrlsDeObjeto,
  tituloPdf,
} from '../../test/pdfFalsos'
import {
  AVISO_DRG_API,
  carregarFechamentoDominio,
  previaComercialComResumoRealApi,
  previaGerentesComEquipeApi,
} from '../../test/previaFalsos'
import { usuarioRapido } from '../../test/usuario'
import { DialogoPreviaFechamento, type DialogoPreviaFechamentoProps } from './DialogoPreviaFechamento'

const COMERCIAL = carregarFechamentoDominio(FECHAMENTO_COMERCIAL_API)
const GERENTES = carregarFechamentoDominio(FECHAMENTO_GERENTES_API)
const VENDEDORES = carregarFechamentoDominio(FECHAMENTO_VENDEDORES_API)

const AVISO_PENDENCIAS = (filiais: string) =>
  `Filiais com lançamentos pendentes: ${filiais}. Se o período for encerrado agora, eles serão congelados sem valor.`
const AVISO_SEM_FAIXAS = (filiais: string) =>
  `Filiais sem tabela de faixas: ${filiais}. As imagens dessas filiais ficarão sem pontuação.`

/**
 * Pré-visualização das imagens de um dashboard (F10.4 — RF-80). O diálogo consulta sozinho
 * `obterPreviaFechamento(fechamento.id)` (`GET /api/ped/fechamentos/{id}/previa`) ao abrir e **não grava
 * nada** (nenhum POST/PUT/DELETE).
 *
 * Interface:
 * - props `{ fechamento: Fechamento; onFechar: () => void; onEncerrar: (previa: PreviaFechamento) => void }`;
 * - diálogo "Pré-visualização — {nome} · {período atual}"; enquanto carrega, "Calculando as imagens…";
 *   erro da API em `role="alert"` dentro do diálogo;
 * - "Nada é gravado na pré-visualização." e "Progresso de lançamentos: {preenchidos} de {total}";
 * - combobox "Filial": uma opção por filial com imagens na prévia, em ordem de código, com o texto
 *   "Filial {código} - {nome} · {N} imagem(ns) · lançamentos completos|lançamentos pendentes[ · sem tabela
 *   de faixas]"; no vínculo por filiais, as filiais vinculadas sem imagem na prévia aparecem como
 *   "Filial {código} · já encerrada" (desabilitadas). Começa na primeira filial com imagens;
 * - "{N} nesta filial · {T} no total";
 * - lista pesquisável "Imagem" (`SelectPesquisavel`, F1.20 — alteração de 17/11/2026, no lugar da tabela
 *   "Imagens da filial {código}" e do campo "Buscar colaborador ou cargo", que deixaram de existir): uma
 *   opção por imagem da filial escolhida, na ordem da navegação; rótulo = colaborador (imagem de filial:
 *   "Imagem da filial"); descrição = "{cargo} · {PED} · {pontuação}" (imagem de filial, sem o cargo:
 *   "{PED} · {pontuação}"); PED "99,99%"; pontuação "8.839,12", "Não calculada: {motivo}" (não calculada
 *   com motivo — alteração de 26/11/2026, F7.16) ou "Sem pontuação" (sem motivo); o gatilho (botão
 *   combobox não editável — alteração de 17/11/2026) mostra a imagem exibida e acompanha a navegação e a
 *   troca de filial; escolher uma opção exibe aquela imagem; a busca fica dentro do dropdown aberto, no
 *   searchbox "Buscar colaborador ou cargo" (rotuloBusca), e encontra por colaborador ou cargo, sem
 *   diferenciar acentos e maiúsculas; sem resultado, "Nenhum colaborador encontrado."; Esc com a lista
 *   aberta fecha só a lista;
 * - a imagem exibida é o PDF embutido da imagem (F10.10, alteração de 17/11/2026, no lugar da
 *   `VisualizacaoImagem`), identificado aqui pelo título "PDF da imagem — Filial {código}[ · {colaborador}]";
 *   carregamento, erros e exportação do PDF ficam em `DialogoPreviaFechamento.pdf.test.tsx`;
 * - navegação "Imagem X de N · Filial F" com "Imagem anterior" e "Próxima imagem" (desabilitados nas
 *   pontas), passando de uma filial para a outra;
 * - avisos de pendências e de falta de faixas (textos acima), a partir do `resumo`;
 * - "Encerrar e gerar {N} imagem(ns)" chama `onEncerrar(previa)`; sem imagens a gerar, o botão não
 *   aparece e o diálogo mostra "Nenhuma imagem a gerar: todas as unidades deste dashboard já foram
 *   encerradas no período atual.";
 * - "Fechar pré-visualização" (e Esc) chama `onFechar`.
 */
describe('F10.4 — DialogoPreviaFechamento (pré-visualização das imagens — RF-80)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    simularUrlsDeObjeto()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  function renderizar(
    props: Partial<DialogoPreviaFechamentoProps> = {},
    previas: Record<number, PreviaFechamentoApiFalsa> = { 1: previaComercialApi() },
    rotas: Record<string, RotaFalsa> = {},
  ) {
    const rotasPrevia: Record<string, RotaFalsa> = {}
    for (const [id, previa] of Object.entries(previas)) {
      rotasPrevia[`GET /api/ped/fechamentos/${id}/previa`] = () => respostaJson(previa)
      rotasPrevia[`GET /api/ped/fechamentos/${id}/previa/pdf`] = (_init, url) => {
        const chave = url.searchParams.get('chave') ?? ''
        return respostaArquivo(conteudoPdfPrevia(Number(id), chave), TIPO_PDF, nomePdfPrevia(Number(id), chave))
      }
    }
    const chamadas = simularApi(fetchFalso, { ...rotasPrevia, ...rotas })
    const onFechar = props.onFechar ?? vi.fn()
    const onEncerrar = props.onEncerrar ?? vi.fn()
    const fechamento = props.fechamento ?? COMERCIAL
    render(<DialogoPreviaFechamento fechamento={fechamento} onFechar={onFechar} onEncerrar={onEncerrar} />)
    return { chamadas, onFechar, onEncerrar }
  }

  const dialogo = (nome = 'Pré-visualização — PED Comercial · 4º tri/2026') => screen.getByRole('dialog', { name: nome })
  const filial = () => within(dialogo()).getByRole('combobox', { name: 'Filial' })
  const opcoesFilial = () =>
    within(filial())
      .getAllByRole('option')
      .map((opcao) => opcao.textContent)
  /** Diálogo de prévia aberto, qualquer que seja o dashboard (o título exato é conferido em `esperarPrevia`). */
  const dialogoAberto = () => screen.getByRole('dialog', { name: /^Pré-visualização — / })
  /** Gatilho (botão combobox, não editável) da lista pesquisável "Imagem" (SelectPesquisavel, F1.20). */
  const imagem = () => within(dialogoAberto()).getByRole('combobox', { name: 'Imagem' })
  /** Barra de pesquisa dentro do dropdown "Imagem" aberto. */
  const buscaImagem = () => within(dialogoAberto()).getByRole('searchbox', { name: 'Buscar colaborador ou cargo' })
  /** Abre a lista "Imagem" (clique no gatilho) e devolve o listbox. */
  async function abrirImagens(user: ReturnType<typeof usuarioRapido>) {
    await user.click(imagem())
    return within(dialogoAberto()).getByRole('listbox')
  }
  const opcoesImagem = () => within(within(dialogoAberto()).getByRole('listbox')).queryAllByRole('option')
  const opcaoImagem = (rotulo: string) => opcoesImagem().find((opcao) => (opcao.textContent ?? '').includes(rotulo))!
  /** Nomes (dentre os informados) que aparecem nas opções da lista aberta, na ordem das opções. */
  const nomesNasOpcoes = (nomes: string[]) =>
    opcoesImagem()
      .map((opcao) => nomes.find((nome) => (opcao.textContent ?? '').includes(nome)))
      .filter((nome): nome is string => nome !== undefined)
  /** A tabela e a busca de colaborador deixaram de existir (alteração de 17/11/2026). */
  const semTabelaNemBusca = () => {
    expect(within(dialogoAberto()).queryByRole('table', { name: /^Imagens da filial/ })).not.toBeInTheDocument()
    expect(within(dialogoAberto()).queryByRole('searchbox', { name: 'Buscar colaborador ou cargo' })).not.toBeInTheDocument()
    expect(within(dialogoAberto()).queryByRole('button', { name: 'Visualizar' })).not.toBeInTheDocument()
  }
  /** PDF embutido da imagem exibida (F10.10), pelo título acessível. */
  const pdfExibido = (titulo: string, escopo: HTMLElement = dialogoAberto()) => within(escopo).findByTitle(titulo)
  const naoGets = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo !== 'GET')

  async function esperarPrevia(nome?: string) {
    const elemento = await screen.findByRole('dialog', { name: nome ?? 'Pré-visualização — PED Comercial · 4º tri/2026' })
    await within(elemento).findByRole('combobox', { name: 'Filial' })
    return elemento
  }

  const TITULO_GERENTES = 'Pré-visualização — PED Gerentes · 11/2026'
  const NOMES = ['Ana Souza', 'Bruno Lima', 'Márcia Lopes']

  async function abrirGerentes() {
    const resultado = renderizar({ fechamento: GERENTES }, { 2: previaGerentesComEquipeApi() })
    const atual = await esperarPrevia(TITULO_GERENTES)
    return { ...resultado, atual }
  }

  describe('carregamento', () => {
    it('consulta a prévia uma vez ("Calculando as imagens…" enquanto espera) e mostra progresso, filiais, avisos e "Nada é gravado"', async () => {
      const { chamadas } = renderizar()

      expect(within(dialogo()).getByText('Calculando as imagens…')).toBeInTheDocument()
      await esperarPrevia()

      const previas = chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/fechamentos/1/previa')
      expect(previas).toHaveLength(1)
      expect(within(dialogo()).queryByText('Calculando as imagens…')).not.toBeInTheDocument()
      expect(within(dialogo()).getByText('Nada é gravado na pré-visualização.')).toBeInTheDocument()
      expect(within(dialogo()).getByText('Progresso de lançamentos: 5 de 6')).toBeInTheDocument()

      // Filiais com quantidade de imagens, lançamentos, falta de faixas e a já encerrada (vínculo por filiais).
      expect(opcoesFilial()).toEqual([
        'Filial 100 · já encerrada',
        'Filial 101 - CAMPO GRANDE · 1 imagem · lançamentos completos',
        'Filial 102 - DOURADOS · 1 imagem · lançamentos pendentes · sem tabela de faixas',
      ])
      expect(within(filial()).getByRole('option', { name: 'Filial 100 · já encerrada' })).toBeDisabled()
      // Começa na primeira filial com imagens.
      expect(filial()).toHaveValue('101')
      expect(within(dialogo()).getByText('1 nesta filial · 2 no total')).toBeInTheDocument()

      expect(within(dialogo()).getByText(AVISO_PENDENCIAS('102'))).toBeInTheDocument()
      expect(within(dialogo()).getByText(AVISO_SEM_FAIXAS('102'))).toBeInTheDocument()
    })

    it('erro da API aparece dentro do diálogo, sem a lista de imagens e sem o botão de encerrar', async () => {
      renderizar({}, {}, { 'GET /api/ped/fechamentos/1/previa': () => respostaErro(400, MENSAGEM_DASHBOARD_NAO_ATIVO) })

      expect(await within(dialogo()).findByRole('alert')).toHaveTextContent(MENSAGEM_DASHBOARD_NAO_ATIVO)
      expect(within(dialogo()).queryByRole('combobox', { name: 'Filial' })).not.toBeInTheDocument()
      expect(within(dialogo()).queryByRole('button', { name: /^Encerrar e gerar/ })).not.toBeInTheDocument()
      expect(within(dialogo()).getByRole('button', { name: 'Fechar pré-visualização' })).toBeInTheDocument()
    })
  })

  describe('imagens de filial (vínculo por filiais)', () => {
    it('lista "Imagem" com "Imagem da filial", PED e pontuação; navegação entre filiais e troca de filial, sem gravar nada', async () => {
      const user = usuarioRapido()
      const { chamadas } = renderizar()
      await esperarPrevia()
      // A tabela e a busca de colaborador deixaram de existir (alteração de 17/11/2026).
      semTabelaNemBusca()

      expect(imagem()).toHaveTextContent('Imagem da filial')
      await abrirImagens(user)
      expect(opcoesImagem()).toHaveLength(1)
      expect(opcaoImagem('Imagem da filial')).toHaveTextContent('99,99% · 8.839,12')
      await user.keyboard('{Escape}')

      // Navegação: "Imagem X de N · Filial F", botões desabilitados nas pontas, passando de uma filial à outra.
      expect(within(dialogo()).getByText('Imagem 1 de 2 · Filial 101')).toBeInTheDocument()
      expect(await pdfExibido(tituloPdf('101'))).toBeInTheDocument()
      expect(within(dialogo()).getByRole('button', { name: 'Imagem anterior' })).toBeDisabled()

      await user.click(within(dialogo()).getByRole('button', { name: 'Próxima imagem' }))

      expect(within(dialogo()).getByText('Imagem 2 de 2 · Filial 102')).toBeInTheDocument()
      expect(await pdfExibido(tituloPdf('102'))).toBeInTheDocument()
      expect(filial()).toHaveValue('102')
      expect(imagem()).toHaveTextContent('Imagem da filial')
      expect(within(dialogo()).getByRole('button', { name: 'Próxima imagem' })).toBeDisabled()

      await user.click(within(dialogo()).getByRole('button', { name: 'Imagem anterior' }))
      expect(within(dialogo()).getByText('Imagem 1 de 2 · Filial 101')).toBeInTheDocument()
      expect(filial()).toHaveValue('101')

      // Trocar a filial mostra a lista e a primeira imagem da filial escolhida.
      await user.selectOptions(filial(), '102')

      expect(await pdfExibido(tituloPdf('102'))).toBeInTheDocument()
      expect(within(dialogo()).getByText('Imagem 2 de 2 · Filial 102')).toBeInTheDocument()
      await abrirImagens(user)
      expect(opcoesImagem()).toHaveLength(1)
      // F7.16 (26/11/2026): a 102 vem com { calculada: false, motivo } — o motivo aparece no lugar de "Sem pontuação".
      expect(opcaoImagem('Imagem da filial')).toHaveTextContent(`0,00% · Não calculada: ${MOTIVO_SEM_FAIXA}`)
      expect(naoGets(chamadas)).toHaveLength(0)
    })
  })

  describe('vínculo por cargos: lista pesquisável "Imagem" (no lugar da tabela e da busca — alteração de 17/11/2026)', () => {
    it('filiais e avisos contam as várias imagens; o campo "Imagem" é um botão com uma opção por colaborador; Esc fecha só a lista', async () => {
      const user = usuarioRapido()
      const { atual, onFechar } = await abrirGerentes()

      expect(within(within(atual).getByRole('combobox', { name: 'Filial' })).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Filial 100 - MATRIZ · 3 imagens · lançamentos pendentes',
        'Filial 102 - DOURADOS · 1 imagem · lançamentos pendentes · sem tabela de faixas',
      ])
      expect(within(atual).getByText('3 nesta filial · 4 no total')).toBeInTheDocument()
      expect(within(atual).getByText(AVISO_PENDENCIAS('100, 102'))).toBeInTheDocument()
      expect(within(atual).getByText(AVISO_SEM_FAIXAS('102'))).toBeInTheDocument()

      semTabelaNemBusca()
      expect(imagem().tagName).toBe('BUTTON')
      expect(imagem()).toHaveAttribute('aria-expanded', 'false')
      expect(imagem()).toHaveTextContent('Ana Souza')
      expect(within(atual).queryByRole('textbox')).not.toBeInTheDocument()
      expect(within(atual).queryByRole('searchbox')).not.toBeInTheDocument()

      await abrirImagens(user)

      expect(imagem()).toHaveAttribute('aria-expanded', 'true')
      expect(buscaImagem()).toHaveFocus()
      expect(buscaImagem()).toHaveValue('')
      expect(buscaImagem()).toHaveAttribute('placeholder', 'Buscar colaborador ou cargo')
      expect(opcoesImagem()).toHaveLength(3)
      expect(nomesNasOpcoes(NOMES)).toEqual(NOMES)
      expect(opcaoImagem('Ana Souza')).toHaveTextContent('Gerente de Loja · 20,00% · 150,00')
      expect(opcaoImagem('Bruno Lima')).toHaveTextContent('Subgerente · 35,50% · 266,25')
      expect(opcaoImagem('Márcia Lopes')).toHaveTextContent('Gerente de Loja · 12,00% · 90,00')
      // A imagem exibida é a opção selecionada.
      expect(opcaoImagem('Ana Souza')).toHaveAttribute('aria-selected', 'true')
      expect(opcaoImagem('Bruno Lima')).not.toHaveAttribute('aria-selected', 'true')

      await user.keyboard('{Escape}')
      expect(within(atual).queryByRole('listbox')).not.toBeInTheDocument()
      expect(within(atual).queryByRole('searchbox')).not.toBeInTheDocument()
      expect(imagem()).toHaveFocus()
      expect(imagem()).toHaveTextContent('Ana Souza')
      expect(onFechar).not.toHaveBeenCalled()
    })

    it('escolha pelo teclado (↓ e Enter) e pelo clique; "Próxima imagem" percorre os colaboradores da filial 100 e segue para a 102', async () => {
      const user = usuarioRapido()
      const { atual } = await abrirGerentes()
      const proxima = () => within(atual).getByRole('button', { name: 'Próxima imagem' })

      expect(await pdfExibido(tituloPdf('100', 'Ana Souza'), atual)).toBeInTheDocument()

      await abrirImagens(user)
      await user.keyboard('{ArrowDown}{Enter}')
      expect(await pdfExibido(tituloPdf('100', 'Bruno Lima'), atual)).toBeInTheDocument()
      expect(within(atual).getByText('Imagem 2 de 4 · Filial 100')).toBeInTheDocument()
      expect(imagem()).toHaveTextContent('Bruno Lima')
      expect(imagem()).not.toHaveTextContent('Ana Souza')

      await user.click(proxima())
      expect(within(atual).getByText('Imagem 3 de 4 · Filial 100')).toBeInTheDocument()
      expect(imagem()).toHaveTextContent('Márcia Lopes')
      expect(imagem()).not.toHaveTextContent('Bruno Lima')

      await abrirImagens(user)
      await user.click(opcaoImagem('Ana Souza'))
      expect(await pdfExibido(tituloPdf('100', 'Ana Souza'), atual)).toBeInTheDocument()
      expect(within(atual).getByText('Imagem 1 de 4 · Filial 100')).toBeInTheDocument()
      expect(imagem()).toHaveTextContent('Ana Souza')
      expect(within(atual).queryByRole('listbox')).not.toBeInTheDocument()

      await abrirImagens(user)
      expect(opcaoImagem('Ana Souza')).toHaveAttribute('aria-selected', 'true')
      expect(opcaoImagem('Márcia Lopes')).not.toHaveAttribute('aria-selected', 'true')
      await user.keyboard('{Escape}')

      await user.click(proxima())
      await user.click(proxima())
      await user.click(proxima())
      expect(within(atual).getByText('Imagem 4 de 4 · Filial 102')).toBeInTheDocument()
      expect(within(atual).getByRole('combobox', { name: 'Filial' })).toHaveValue('102')
      expect(await pdfExibido(tituloPdf('102', 'Diego Rocha'), atual)).toBeInTheDocument()
      // A lista "Imagem" acompanha a troca de filial pela navegação.
      expect(imagem()).toHaveTextContent('Diego Rocha')
      expect(proxima()).toBeDisabled()
    })

    it('busca por nome (sem acentos e maiúsculas) e por cargo, sem resultado, Esc sem trocar a imagem, vazia a cada abertura e Enter escolhe', async () => {
      const user = usuarioRapido()
      const { atual } = await abrirGerentes()
      await abrirImagens(user)

      await user.type(buscaImagem(), 'MARCIA')
      expect(opcoesImagem()).toHaveLength(1)
      expect(nomesNasOpcoes(NOMES)).toEqual(['Márcia Lopes'])

      await user.clear(buscaImagem())
      await user.type(buscaImagem(), 'subgerente')
      expect(opcoesImagem()).toHaveLength(1)
      expect(nomesNasOpcoes(NOMES)).toEqual(['Bruno Lima'])

      await user.clear(buscaImagem())
      await user.type(buscaImagem(), 'zzz')
      expect(within(atual).getByText('Nenhum colaborador encontrado.')).toBeInTheDocument()
      await user.clear(buscaImagem())
      expect(nomesNasOpcoes(NOMES)).toEqual(NOMES)

      // Buscar sem escolher (e sair com Esc) não troca a imagem exibida.
      await user.type(buscaImagem(), 'bruno')
      await user.keyboard('{Escape}')
      expect(imagem()).toHaveTextContent('Ana Souza')
      expect(imagem()).not.toHaveTextContent('Bruno Lima')
      expect(within(atual).getByText('Imagem 1 de 4 · Filial 100')).toBeInTheDocument()
      expect(await pdfExibido(tituloPdf('100', 'Ana Souza'), atual)).toBeInTheDocument()

      // A barra de pesquisa começa vazia a cada abertura; buscar e escolher com Enter exibe a imagem encontrada.
      await abrirImagens(user)
      expect(buscaImagem()).toHaveValue('')
      expect(nomesNasOpcoes(NOMES)).toEqual(NOMES)
      await user.type(buscaImagem(), 'marcia{Enter}')

      expect(await pdfExibido(tituloPdf('100', 'Márcia Lopes'), atual)).toBeInTheDocument()
      expect(within(atual).getByText('Imagem 3 de 4 · Filial 100')).toBeInTheDocument()
      expect(imagem()).toHaveTextContent('Márcia Lopes')
      expect(imagem()).toHaveFocus()
    })
  })

  describe('encerrar a partir da prévia e fechar', () => {
    it('"Encerrar e gerar 2 imagens" chama onEncerrar com a prévia carregada, sem gravar nada; "Fechar pré-visualização" e Esc chamam onFechar', async () => {
      const user = usuarioRapido()
      const { chamadas, onEncerrar, onFechar } = renderizar()
      await esperarPrevia()

      await user.click(within(dialogo()).getByRole('button', { name: 'Encerrar e gerar 2 imagens' }))

      expect(onEncerrar).toHaveBeenCalledTimes(1)
      const previa = (onEncerrar as ReturnType<typeof vi.fn>).mock.calls[0][0] as PreviaFechamento
      expect(previa.resumo.imagensAGerar).toBe(2)
      expect(previa.imagens.map((imagem) => imagem.chave)).toEqual(['filial:101', 'filial:102'])
      expect(naoGets(chamadas)).toHaveLength(0)

      await user.click(within(dialogo()).getByRole('button', { name: 'Fechar pré-visualização' }))
      expect(onFechar).toHaveBeenCalledTimes(1)

      await user.keyboard('{Escape}')
      await waitFor(() => expect(onFechar).toHaveBeenCalledTimes(2))
    })

    it('com uma imagem a gerar, o botão fica no singular; sem pendências e com faixas, não há os avisos', async () => {
      const previa = previaComercialApi()
      previa.imagens = previa.imagens.slice(0, 1)
      previa.resumo['imagens a gerar'] = 1
      previa.resumo['unidades com pendencias'] = []
      previa.resumo['unidades sem tabela de faixas'] = []
      renderizar({}, { 1: previa })
      await esperarPrevia()

      expect(within(dialogo()).getByRole('button', { name: 'Encerrar e gerar 1 imagem' })).toBeInTheDocument()
      expect(within(dialogo()).queryByText(/^Filiais com lançamentos pendentes/)).not.toBeInTheDocument()
      expect(within(dialogo()).queryByText(/^Filiais sem tabela de faixas/)).not.toBeInTheDocument()
    })

    it('sem imagens a gerar, explica que todas as unidades já foram encerradas e não oferece encerrar', async () => {
      const vazia: PreviaFechamentoApiFalsa = {
        ...previaComercialApi(),
        resumo: { ...previaComercialApi().resumo, 'imagens a gerar': 0, 'unidades ja encerradas': 2 },
        imagens: [],
      }
      renderizar({ fechamento: VENDEDORES }, { 6: vazia })

      const atual = await screen.findByRole('dialog', { name: 'Pré-visualização — PED Vendedores · 2026' })
      expect(
        await within(atual).findByText(
          'Nenhuma imagem a gerar: todas as unidades deste dashboard já foram encerradas no período atual.',
        ),
      ).toBeInTheDocument()
      expect(within(atual).queryByRole('button', { name: /^Encerrar e gerar/ })).not.toBeInTheDocument()
    })
  })

  /**
   * Resumo de 24/11/2026 (resposta do back-end de 25/11/2026,
   * `docs/backend/FRONT-resposta-verificacao-swagger-2026-11-25.md`, seções 2 e 4):
   * - "Progresso da filial {código}: {preenchidos} de {total}" (inteiros com `formatarInteiro`) para a filial
   *   escolhida, além do progresso do dashboard; sem o campo, ou sem a filial nele, nada aparece;
   * - cada item de `resumo.avisos` (hoje só o do DRG) aparece **uma vez**, no topo, junto dos avisos de
   *   pendências e de falta de faixas; o texto idêntico em `imagens[].avisos` é ocultado da imagem.
   */
  describe('progresso por filial e aviso geral do DRG (resumo de 24/11/2026)', () => {
    function renderizarResumoReal(previa = previaComercialComResumoRealApi()) {
      return renderizar({}, { 1: previa as unknown as PreviaFechamentoApiFalsa })
    }

    it('progresso da filial escolhida acompanha a navegação e a troca de filial; o aviso do DRG aparece uma vez, no topo', async () => {
      const user = usuarioRapido()
      renderizarResumoReal()
      await esperarPrevia()

      expect(filial()).toHaveValue('101')
      expect(within(dialogo()).getByText('Progresso da filial 101: 3 de 3')).toBeInTheDocument()
      expect(within(dialogo()).getByText('Progresso de lançamentos: 5 de 6')).toBeInTheDocument()
      expect(within(dialogo()).getAllByText(AVISO_DRG_API)).toHaveLength(1)
      const aviso = within(dialogo()).getByText(AVISO_DRG_API)
      const pendencias = within(dialogo()).getByText(/^Filiais com lançamentos pendentes: 102\./)
      expect(aviso.compareDocumentPosition(filial()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(pendencias.compareDocumentPosition(filial()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      await user.click(within(dialogo()).getByRole('button', { name: 'Próxima imagem' }))
      expect(await pdfExibido(tituloPdf('102'))).toBeInTheDocument()
      expect(within(dialogo()).getByText('Progresso da filial 102: 2 de 3')).toBeInTheDocument()
      expect(within(dialogo()).getAllByText(AVISO_DRG_API)).toHaveLength(1)

      await user.selectOptions(filial(), '101')
      expect(await within(dialogo()).findByText('Progresso da filial 101: 3 de 3')).toBeInTheDocument()
      expect(within(dialogo()).queryByText('Progresso da filial 102: 2 de 3')).not.toBeInTheDocument()
    })

    it('contagens com milhar em pt-BR (formatarInteiro)', async () => {
      renderizarResumoReal(previaComercialComResumoRealApi([{ filial: '101', 'nome filial': 'CAMPO GRANDE', preenchidos: 1234, total: 2000 }]))
      await esperarPrevia()

      expect(within(dialogo()).getByText('Progresso da filial 101: 1.234 de 2.000')).toBeInTheDocument()
    })

    it('sem a filial escolhida no campo, não mostra o progresso da filial; a outra filial mostra', async () => {
      const user = usuarioRapido()
      renderizarResumoReal(previaComercialComResumoRealApi([{ filial: '102', 'nome filial': 'DOURADOS', preenchidos: 2, total: 3 }]))
      await esperarPrevia()

      expect(within(dialogo()).queryByText(/^Progresso da filial/)).not.toBeInTheDocument()

      await user.selectOptions(filial(), '102')

      expect(await within(dialogo()).findByText('Progresso da filial 102: 2 de 3')).toBeInTheDocument()
    })

    it.each([
      ['lista vazia', []],
      ['ausente', undefined],
    ])('sem o campo (%s), nenhum progresso de filial aparece; o do dashboard continua', async (_caso, progresso) => {
      const api = previaComercialComResumoRealApi()
      if (progresso === undefined) delete api.resumo['progresso por filial']
      else api.resumo['progresso por filial'] = progresso
      renderizarResumoReal(api)
      await esperarPrevia()

      expect(within(dialogo()).queryByText(/^Progresso da filial/)).not.toBeInTheDocument()
      expect(within(dialogo()).getByText('Progresso de lançamentos: 5 de 6')).toBeInTheDocument()
    })
  })
})
