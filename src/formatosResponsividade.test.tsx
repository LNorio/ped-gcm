import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CabecalhoMesPreenchimento } from './pages/preenchimento/CabecalhoMesPreenchimento'
import { rotuloEncerrar, textoImagens } from './pages/fechamentos/previaFechamento'
import { TabelaFechamentos } from './pages/fechamentos/TabelaFechamentos'
import type { UsePdfImagemResultado } from './pages/fechamentos/usePdfImagem'
import { VisualizadorPdf } from './pages/fechamentos/VisualizadorPdf'
import { PeriodosEmAberto } from './pages/inicio/PeriodosEmAberto'
import { TabelaTipos } from './pages/tipos/TabelaTipos'
import { paraFechamento } from './services/adaptadores'
import { validarIntegracao } from './services/dadosExternosService'
import { definirToken, limparToken } from './services/sessao'
import { respostaJson, simularApi } from './test/apiFalsa'
import { fechamentosApi } from './test/fechamentosFalsos'
import { telaPreenchimento } from './test/preenchimentoTelaFalsos'
import { TIPO_LOGISTICA_API, tipoDominio } from './test/tiposFalsos'
import type { Fechamento, PeriodoEmAbertoInicio, TipoApontamento } from './types/dominio'
import { formatarInteiro } from './utils/formato'

/**
 * F12.2 (RNF-03, RNF-04) — revisão de formatos pt-BR e de responsividade de 24/11/2026:
 * - `formatarInteiro` (`src/utils/formato.ts`): contagens com separador de milhar ("1.500"), sem decimais;
 *   `null`, `undefined` e `NaN` → texto vazio;
 * - contagens que usam `formatarInteiro` e singular/plural **pelo total**: prévia do fechamento
 *   (`textoImagens`, `rotuloEncerrar`), tabela de Fechamentos, "Períodos em aberto" do Início, cabeçalho do
 *   mês do Preenchimento e coluna "Apontamentos" de Tipos (o resumo do vínculo do dashboard está em
 *   `SecoesDashboard.acessibilidade.test.tsx`; a aba ativa visível, em `LayoutPrincipal.acessibilidade.test.tsx`);
 * - `resultado` numérico dos cálculos de `POST /api/ped/integracao/validar` com vírgula decimal, sem zeros
 *   desnecessários e sem separador de milhar, como o motor local; `resultado` em texto continua como veio;
 * - `VisualizadorPdf`: link "Abrir PDF em nova aba" abaixo do `iframe` (telas pequenas e navegadores que não
 *   mostram PDF embutido), com a URL do PDF, `target="_blank"` e `rel` com `noopener`; sem PDF, sem link.
 */

describe('F12.2 — formatarInteiro (contagens com separador de milhar)', () => {
  it.each([
    [0, '0'],
    [1, '1'],
    [999, '999'],
    [1000, '1.000'],
    [1500, '1.500'],
    [12345, '12.345'],
    [1234567, '1.234.567'],
    [-1500, '-1.500'],
  ])('%d vira "%s"', (valor, esperado) => {
    expect(formatarInteiro(valor)).toBe(esperado)
  })

  it('não mostra vírgula para inteiros e devolve texto vazio para null, undefined e NaN', () => {
    expect(formatarInteiro(2000)).not.toContain(',')
    expect(formatarInteiro(null)).toBe('')
    expect(formatarInteiro(undefined)).toBe('')
    expect(formatarInteiro(Number.NaN)).toBe('')
  })
})

describe('F12.2 — previaFechamento: contagens de imagens com separador de milhar', () => {
  it.each([
    [1, '1 imagem'],
    [2, '2 imagens'],
    [0, '0 imagens'],
    [1000, '1.000 imagens'],
    [1500, '1.500 imagens'],
  ])('textoImagens(%d) é "%s"', (quantidade, esperado) => {
    expect(textoImagens(quantidade)).toBe(esperado)
  })

  it.each([
    [1, 'Encerrar e gerar 1 imagem'],
    [3, 'Encerrar e gerar 3 imagens'],
    [1500, 'Encerrar e gerar 1.500 imagens'],
    [12345, 'Encerrar e gerar 12.345 imagens'],
  ])('rotuloEncerrar(%d) é "%s"', (quantidade, esperado) => {
    expect(rotuloEncerrar(quantidade)).toBe(esperado)
  })
})

describe('F12.2 — TabelaFechamentos: plural pelo total e separador de milhar', () => {
  const FECHAMENTOS: Fechamento[] = fechamentosApi().map(paraFechamento)
  const porNome = (nome: string) => FECHAMENTOS.find((f) => f.nome === nome)!

  function linha(fechamentos: Fechamento[], nome: string): HTMLElement {
    render(<TabelaFechamentos fechamentos={fechamentos} onPrevisualizar={vi.fn()} onEncerrar={vi.fn()} />)
    const tabela = screen.getByRole('table', { name: 'Fechamentos por dashboard' })
    const tr = within(tabela).getByText(nome).closest('tr')
    if (!tr) throw new Error(`Linha de ${nome} não encontrada`)
    return tr
  }

  it.each([
    [0, 1, '0 de 1 lançamento'],
    [1, 1, '1 de 1 lançamento'],
    [0, 2, '0 de 2 lançamentos'],
    [0, 0, '0 de 0 lançamentos'],
    [1234, 1500, '1.234 de 1.500 lançamentos'],
  ])('progresso %d de %d: "%s"', (preenchidos, total, esperado) => {
    const tr = linha([{ ...porNome('PED Gerentes'), progresso: { preenchidos, total } }], 'PED Gerentes')

    expect(within(tr).getByText(esperado)).toBeInTheDocument()
  })

  it('vínculo por colaboradores com 1.500 itens e 1.500 unidades: "1.500 colaboradores vinculados" e "1.500 colaboradores"', () => {
    const itens = Array.from({ length: 1500 }, (_, i) => String(i + 1))
    const tr = linha([{ ...porNome('PED Vendedores'), itensVinculados: itens, unidadesDeImagem: 1500 }], 'PED Vendedores')

    expect(within(tr).getByText('1.500 colaboradores vinculados')).toBeInTheDocument()
    expect(within(tr).getByText('1.500 colaboradores')).toBeInTheDocument()
  })
})

describe('F12.2 — PeriodosEmAberto: plural pelo total e separador de milhar no progresso', () => {
  const COMERCIAL: PeriodoEmAbertoInicio = {
    id: 1,
    nome: 'PED Comercial',
    periodicidade: 'trimestral',
    periodoAtual: '4º tri/2026',
    periodoEncerrado: false,
    filiaisAbertas: 3,
    progresso: { preenchidos: 5, total: 9 },
  }

  it.each([
    [0, 1, '0 de 1 lançamento'],
    [1, 1, '1 de 1 lançamento'],
    [0, 2, '0 de 2 lançamentos'],
    [5, 9, '5 de 9 lançamentos'],
    [1234, 1500, '1.234 de 1.500 lançamentos'],
  ])('progresso %d de %d: "%s"', (preenchidos, total, esperado) => {
    render(
      <MemoryRouter>
        <PeriodosEmAberto periodos={[{ ...COMERCIAL, progresso: { preenchidos, total } }]} />
      </MemoryRouter>,
    )

    expect(within(screen.getByRole('region', { name: 'Períodos em aberto' })).getByText(esperado)).toBeInTheDocument()
  })
})

describe('F12.2 — CabecalhoMesPreenchimento: plural pelo total e separador de milhar no progresso', () => {
  it.each([
    [0, 1, '0 de 1 apontamento preenchido'],
    [1, 1, '1 de 1 apontamento preenchido'],
    [0, 2, '0 de 2 apontamentos preenchidos'],
    [2, 3, '2 de 3 apontamentos preenchidos'],
    [1234, 1500, '1.234 de 1.500 apontamentos preenchidos'],
  ])('progresso %d de %d: "%s"', (preenchidos, total, esperado) => {
    render(<CabecalhoMesPreenchimento tela={telaPreenchimento({ progresso: { preenchidos, total } })} />)

    expect(within(screen.getByRole('region', { name: 'Resumo do mês' })).getByText(esperado)).toBeInTheDocument()
  })
})

describe('F12.2 — TabelaTipos: contagem de apontamentos com separador de milhar', () => {
  /** Índice da coluna "Apontamentos" (Nome, Origem, Grupos vinculados, Apontamentos, Ações). */
  const COLUNA_APONTAMENTOS = 3

  it.each([
    [0, '0'],
    [999, '999'],
    [1500, '1.500'],
    [1234567, '1.234.567'],
  ])('%d apontamentos aparece como "%s"', (quantidade, esperado) => {
    const tipos: TipoApontamento[] = [{ ...tipoDominio(TIPO_LOGISTICA_API), quantidadeApontamentos: quantidade }]
    render(<TabelaTipos tipos={tipos} podeEditar podeExcluir onEditar={vi.fn()} onExcluir={vi.fn()} />)
    const linha = screen.getByRole('cell', { name: 'Logística' }).closest('tr')
    if (!linha) throw new Error('Linha de Logística não encontrada')

    expect(within(linha).getAllByRole('cell')[COLUNA_APONTAMENTOS]).toHaveTextContent(new RegExp(`^${esperado.replace(/\./g, '\\.')}$`))
  })
})

describe('F12.2 — validarIntegracao: resultado numérico do cálculo com vírgula decimal', () => {
  const ROTA = '/api/ped/integracao/validar'
  const ENTRADA = '{"filtro": {"dias": "(%mesesRetro% * 30) - 0,5"}}'
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  async function resultadoDe(resultado: unknown): Promise<string | undefined> {
    simularApi(fetchFalso, {
      [`POST ${ROTA}`]: () =>
        respostaJson({
          entrada: {
            valido: true,
            'variaveis usadas': ['mesesRetro'],
            calculos: [{ caminho: 'filtro.dias', expressao: '(%mesesRetro% * 30) - 0,5', resultado }],
            previa: { filtro: { dias: '89,5' } },
          },
        }),
    })
    const { entrada } = await validarIntegracao({ parametrosEntrada: ENTRADA })
    return entrada?.valido ? entrada.calculos[0]?.resultado : undefined
  }

  it.each([
    [89.5, '89,5'],
    [89, '89'],
    [0.25, '0,25'],
    [-0.5, '-0,5'],
    [1500.25, '1500,25'],
    [0, '0'],
  ])('resultado %d vira "%s"', async (numero, esperado) => {
    expect(await resultadoDe(numero)).toBe(esperado)
  })

  it('resultado em texto continua como veio ("01/07/2026" e "89.5" em texto)', async () => {
    expect(await resultadoDe('01/07/2026')).toBe('01/07/2026')
    expect(await resultadoDe('89.5')).toBe('89.5')
  })
})

describe('F12.2 — VisualizadorPdf: link "Abrir PDF em nova aba"', () => {
  const TITULO = 'PDF da imagem — Filial 101'
  const URL_PDF = 'blob:teste/42'
  const link = () => screen.getByRole('link', { name: 'Abrir PDF em nova aba' })
  const semLink = () => expect(screen.queryByRole('link', { name: 'Abrir PDF em nova aba' })).not.toBeInTheDocument()

  function pdf(parcial: Partial<UsePdfImagemResultado> = {}): UsePdfImagemResultado {
    return { url: URL_PDF, arquivo: null, carregando: false, erro: null, aguardandoLimite: false, tentarNovamente: vi.fn(), ...parcial }
  }

  it('com o PDF carregado, o link abaixo do iframe aponta para a URL do PDF (em nova aba, rel="noopener") e acompanha a troca de PDF', () => {
    const { rerender } = render(<VisualizadorPdf pdf={pdf()} titulo={TITULO} />)

    const iframe = screen.getByTitle(TITULO)
    expect(iframe).toHaveAttribute('src', URL_PDF)
    expect(link()).toHaveAttribute('href', URL_PDF)
    expect(link()).toHaveAttribute('target', '_blank')
    expect(link().getAttribute('rel') ?? '').toMatch(/(^|\s)noopener(\s|$)/)
    expect(iframe.compareDocumentPosition(link()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    rerender(<VisualizadorPdf pdf={pdf({ url: 'blob:teste/43' })} titulo={TITULO} />)
    expect(link()).toHaveAttribute('href', 'blob:teste/43')
  })

  it('sem PDF (gerando ou com erro), não há link', () => {
    const { rerender } = render(<VisualizadorPdf pdf={pdf({ url: null, carregando: true })} titulo={TITULO} />)
    semLink()

    rerender(<VisualizadorPdf pdf={pdf({ url: null, erro: 'Falha ao gerar o PDF.' })} titulo={TITULO} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Falha ao gerar o PDF.')
    semLink()
  })
})
