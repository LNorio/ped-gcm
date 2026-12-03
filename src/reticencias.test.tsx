import { render, screen, waitFor, within } from '@testing-library/react'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SeletorBusca, type SeletorBuscaProps } from './components/SeletorBusca'
import { DialogoHistoricoFaixas } from './pages/faixas/DialogoHistoricoFaixas'
import { DialogoEncerrarFechamento } from './pages/fechamentos/DialogoEncerrarFechamento'
import { FormularioIndicador } from './pages/indicadores/FormularioIndicador'
import { paraApontamento, paraDadoExterno, paraTabelaFaixas } from './services/adaptadores'
import { definirToken, limparToken } from './services/sessao'
import { respostaJson, simularApi } from './test/apiFalsa'
import { APONTAMENTO_ROTEIRO_API } from './test/apontamentosFalsos'
import { DADO_FATURAMENTO_API } from './test/dadosExternosFalsos'
import { TABELA_COMERCIAL_101_API, historicoFaixasApi, versaoFaixasApi } from './test/faixasFalsos'
import { FECHAMENTO_COMERCIAL_API, previaComercialApi, respostaEncerramentoApi } from './test/fechamentosFalsos'
import { carregarFechamentoDominio, carregarPreviaDominio } from './test/previaFalsos'
import { usuarioRapido } from './test/usuario'
import type { NovoIndicador } from './types/dominio'

/**
 * F12.11 (RNF-03, RNF-04) — reticências padronizadas. Decisão do usuário de 02/12/2026: todos os textos
 * da interface usam o caractere único "…" (U+2026), e não três pontos "..." (ex.: "Carregando…",
 * "Salvando…", "Encerrando…", placeholders "Buscar…").
 *
 * Teste estático (varredura): lê o código-fonte de produção em src/ (sem os arquivos de teste e sem os
 * auxiliares de src/test/) e, pela árvore sintática do TypeScript, examina apenas os textos — strings
 * literais, partes literais de template strings e texto JSX (inclusive valores de atributos JSX). Assim, o
 * operador spread (`...obj`, `[...lista]`, `{...props}`) e os comentários (inclusive JSDoc) nunca são
 * apontados.
 *
 * Testes pontuais (componentes): textos com "…" que só aparecem em certos estados (placeholder padrão do
 * `SeletorBusca`, carga e buscas da composição do indicador, "Encerrando…" e "Carregando faixas da versão
 * v{N}…"), conferidos como o usuário os vê.
 *
 * A conferência visual em 360 px (grade do editor de faixas e `MenuAcoes` abrindo para cima) é manual,
 * feita pelo usuário no navegador, e não faz parte deste teste.
 */

const RETICENCIAS = '…'
const TRES_PONTOS = '...'

const FONTES = import.meta.glob<string>(
  ['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/test/**', '!/src/**/*.d.ts'],
  { query: '?raw', import: 'default', eager: true },
)

interface Ocorrencia {
  linha: number
  texto: string
}

/** Textos (strings, templates, JSX) do código que contêm "..."; comentários e spread não são textos. */
function textosComTresPontos(fonte: string, arquivo = 'arquivo.tsx'): Ocorrencia[] {
  const tipo = arquivo.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const raiz = ts.createSourceFile(arquivo, fonte, ts.ScriptTarget.Latest, true, tipo)
  const encontrados: Ocorrencia[] = []

  function visitar(no: ts.Node) {
    let texto: string | null = null
    if (
      ts.isStringLiteral(no) ||
      ts.isNoSubstitutionTemplateLiteral(no) ||
      ts.isTemplateHead(no) ||
      ts.isTemplateMiddle(no) ||
      ts.isTemplateTail(no) ||
      ts.isJsxText(no)
    ) {
      texto = no.text
    }
    if (texto !== null && texto.includes(TRES_PONTOS)) {
      encontrados.push({ linha: raiz.getLineAndCharacterOfPosition(no.getStart(raiz)).line + 1, texto: texto.trim() })
    }
    ts.forEachChild(no, visitar)
  }

  visitar(raiz)
  return encontrados
}

describe('F12.11 — Reticências padronizadas com o caractere "…" (U+2026)', () => {
  describe('varredura (verificação do próprio verificador)', () => {
    it('aponta "..." em string literal, template string, texto JSX e atributo JSX', () => {
      const fonte = [
        "const a = 'Carregando...'",
        'const b = "Salvando..."',
        'const c = `Buscar ${rotulo}...`',
        'const d = `Encerrando...`',
        'const e = <p>Carregando variáveis...</p>',
        'const f = <Campo placeholder="Buscar grupo..." />',
        "const g = <RegiaoStatus mensagem={ativo ? 'Gerando a prévia...' : null} />",
      ].join('\n')

      expect(textosComTresPontos(fonte).map((o) => o.linha)).toEqual([1, 2, 3, 4, 5, 6, 7])
    })

    it('não aponta spread, comentários (de linha, de bloco, JSDoc e JSX) nem textos que já usam "…"', () => {
      const spread = [
        'const a = { ...obj, b: 1 }',
        'const c = [...lista, item]',
        'const d = <Componente {...props} />',
        'function e(...args: number[]) { return f(...args) }',
        'type G = [...A, ...B]',
        'const { x, ...resto } = objeto',
      ].join('\n')
      const comentarios = [
        '// Carregando... (comentário)',
        '/* GET .../previa */',
        '/** Placeholder da busca; o padrão é "{rotuloBusca}...". */',
        'const a = <div>{/* Carregando... */}</div>',
      ].join('\n')
      const comReticencias = [`const a = 'Carregando${RETICENCIAS}'`, `const b = <p>Buscar grupo${RETICENCIAS}</p>`].join('\n')

      expect(textosComTresPontos(spread)).toEqual([])
      expect(textosComTresPontos(comentarios)).toEqual([])
      expect(textosComTresPontos(comReticencias)).toEqual([])
    })
  })

  it('nenhum texto de interface do código de produção de src/ usa "..." (três pontos): todos usam "…"', () => {
    const arquivos = Object.keys(FONTES)
    // A varredura encontra o código de produção e ignora os testes e src/test/.
    expect(arquivos).toContain('/src/rotas.tsx')
    expect(arquivos).toContain('/src/components/SeletorBusca.tsx')
    expect(arquivos.some((arquivo) => /\.test\.tsx?$/.test(arquivo))).toBe(false)
    expect(arquivos.some((arquivo) => arquivo.startsWith('/src/test/'))).toBe(false)

    const violacoes = Object.entries(FONTES).flatMap(([arquivo, fonte]) =>
      textosComTresPontos(fonte, arquivo).map(({ linha, texto }) => `${arquivo}:${linha}: ${JSON.stringify(texto)}`),
    )

    expect(violacoes).toEqual([])
    // Analisa centenas de arquivos: limite de tempo próprio, para não falhar por lentidão da máquina.
  }, 60_000)
})

describe('F12.11 — Reticências com "…" nos textos que dependem de estado (componentes)', () => {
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

  it('SeletorBusca: sem placeholderBusca, o placeholder é "{rotuloBusca}…"; com placeholderBusca, usa o texto informado', () => {
    const props: SeletorBuscaProps = {
      textoBotao: 'Selecionar indicador',
      aberto: true,
      onAlternar: vi.fn(),
      rotuloBusca: 'Buscar indicador',
      busca: '',
      onBusca: vi.fn(),
      rotuloLista: 'Indicadores',
      opcoes: [{ id: '1', nome: 'Cobertura de visitas' }],
      mensagemVazia: null,
      onEscolher: vi.fn(),
    }
    const busca = () => screen.getByRole('searchbox', { name: 'Buscar indicador' })
    const { rerender } = render(<SeletorBusca {...props} />)
    expect(busca()).toHaveAttribute('placeholder', 'Buscar indicador…')

    rerender(<SeletorBusca {...props} placeholderBusca="Buscar por nome, cargo ou filial…" />)
    expect(busca()).toHaveAttribute('placeholder', 'Buscar por nome, cargo ou filial…')
  })

  it('FormularioIndicador: "Carregando apontamentos e dados externos…" na carga e buscas "Buscar apontamento…" e "Buscar dado externo…"', async () => {
    const user = usuarioRapido()
    const props = {
      apontamentos: [APONTAMENTO_ROTEIRO_API].map(paraApontamento),
      dadosExternos: [DADO_FATURAMENTO_API].map(paraDadoExterno),
      erroComponentes: null,
      salvando: false,
      erro: null,
      onSalvar: vi.fn<(dados: NovoIndicador) => void>(),
      onCancelar: vi.fn(),
    }
    const { rerender } = render(<FormularioIndicador {...props} carregandoComponentes />)
    expect(screen.getByRole('status')).toHaveTextContent('Carregando apontamentos e dados externos…')

    rerender(<FormularioIndicador {...props} carregandoComponentes={false} />)
    const apontamentos = screen.getByRole('group', { name: 'Apontamentos' })
    const dadoExterno = screen.getByRole('group', { name: 'Dado externo' })
    await user.click(within(apontamentos).getByRole('button', { name: 'Selecionar apontamento' }))
    expect(within(apontamentos).getByRole('searchbox', { name: 'Buscar apontamento' })).toHaveAttribute('placeholder', 'Buscar apontamento…')
    await user.click(within(dadoExterno).getByRole('button', { name: 'Selecionar dado externo' }))
    expect(within(dadoExterno).getByRole('searchbox', { name: 'Buscar dado externo' })).toHaveAttribute('placeholder', 'Buscar dado externo…')
  })

  it('DialogoEncerrarFechamento: "Calculando as imagens…" ao consultar a prévia e "Encerrando…" (desabilitado) enquanto grava', async () => {
    const user = usuarioRapido()
    const comercial = carregarFechamentoDominio(FECHAMENTO_COMERCIAL_API)
    const dialogo = () => screen.getByRole('dialog', { name: 'Encerrar PED Comercial — 4º tri/2026' })
    const previa = await carregarPreviaDominio(fetchFalso, previaComercialApi(), 1)
    let liberar: (resposta: Response) => void = () => {}
    simularApi(fetchFalso, {
      'GET /api/ped/fechamentos/1/previa': () => new Promise<Response>(() => {}),
      'POST /api/ped/fechamentos/1/encerrar': () => new Promise<Response>((resolver) => (liberar = resolver)),
    })
    const { unmount } = render(<DialogoEncerrarFechamento fechamento={comercial} onCancelar={vi.fn()} onEncerrado={vi.fn()} />)
    expect(within(dialogo()).getByText('Calculando as imagens…')).toBeInTheDocument()
    unmount()

    const onEncerrado = vi.fn()
    render(<DialogoEncerrarFechamento fechamento={comercial} previa={previa} onCancelar={vi.fn()} onEncerrado={onEncerrado} />)
    await user.click(within(dialogo()).getByRole('button', { name: 'Encerrar e gerar 2 imagens' }))

    expect(await within(dialogo()).findByRole('button', { name: 'Encerrando…' })).toBeDisabled()
    liberar(respostaJson(respostaEncerramentoApi()))
    await waitFor(() => expect(onEncerrado).toHaveBeenCalledTimes(1))
  })

  it('DialogoHistoricoFaixas: "Carregando histórico…" ao abrir e "Carregando faixas da versão v1…" ao ver uma versão', async () => {
    const user = usuarioRapido()
    const rota = '/api/ped/faixas/1'
    let liberarHistorico: (resposta: Response) => void = () => {}
    let liberarVersao: (resposta: Response) => void = () => {}
    simularApi(fetchFalso, {
      [`GET ${rota}/historico`]: () => new Promise<Response>((resolver) => (liberarHistorico = resolver)),
      [`GET ${rota}/versoes/1`]: () => new Promise<Response>((resolver) => (liberarVersao = resolver)),
    })
    render(<DialogoHistoricoFaixas tabela={paraTabelaFaixas(TABELA_COMERCIAL_101_API)} onFechar={vi.fn()} />)
    const dialogo = () => screen.getByRole('dialog', { name: 'Histórico de versões' })
    expect(within(dialogo()).getByRole('status')).toHaveTextContent('Carregando histórico…')

    liberarHistorico(respostaJson(historicoFaixasApi()))
    await waitFor(() => expect(within(dialogo()).getByRole('table', { name: 'Versões' })).toBeInTheDocument())
    await user.click(within(dialogo()).getByRole('button', { name: 'Ver faixas da versão v1' }))

    expect(await within(dialogo()).findByText('Carregando faixas da versão v1…')).toBeInTheDocument()
    liberarVersao(respostaJson(versaoFaixasApi(1)))
    expect(await within(dialogo()).findByRole('table', { name: 'Faixas da versão v1' })).toBeInTheDocument()
  })
})
