import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraIndicador } from '../../services/adaptadores'
import { comoValidadorRecebe, ERRO_ULTIMA_CONSULTA_META, INDICADOR_COBERTURA_VISITAS_API, INDICADOR_META_AGUARDANDO_API, INDICADOR_META_API_CONFIGURADO_API, INDICADOR_META_API_PENDENTE_API, INDICADOR_META_CONSULTADO_API, INDICADOR_META_DADO_EXTERNO_API, INDICADOR_META_ERRO_API, INDICADOR_META_ERRO_CONSULTA_API, INDICADOR_META_SEM_META_NO_MES_API, type IndicadorApiFalso } from '../../test/indicadoresFalsos'
import { escolherAcao, itensDoMenuAcoes, rotuloAcoesIndicador } from '../../test/menuAcoes'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import type { Indicador } from '../../types/dominio'
import { TabelaIndicadores, type TabelaIndicadoresProps } from './TabelaIndicadores'

/**
 * F6.11 — Meta buscada via API na listagem.
 * - Etiqueta "Integração pendente (TI)" (tom alerta, mesmo texto da aba Dados Externos) quando a
 *   integração da meta está pendente (`indicador.integracao.pendente`), logo após as etiquetas de meta
 *   ("Meta a definir" / "Meta pendente em N filiais") e antes de "Componentes desativados" e "Inativo".
 * - Coluna Meta: "Via API" quando `origemDaMeta === 'terceiro'`.
 * - Menu (props opcionais `podeConfigurarIntegracao`, padrão `false`, e `onConfigurarIntegracao`): só em
 *   indicadores com origem `terceiro`, logo após "Ver detalhes": "Preencher integração" quando pendente,
 *   "Configurações" quando já configurada.
 * Contrato final (10/11/2026): os indicadores daqui são da fonte `integracao`; a etiqueta segue
 * `situacaoDaMetaViaApi` (`integracao_pendente`) — ver `TabelaIndicadores.fonteDaMeta.test.tsx`.
 */
const PENDENTE = paraIndicador(INDICADOR_META_API_PENDENTE_API)
const CONFIGURADO = paraIndicador(INDICADOR_META_API_CONFIGURADO_API)
const COBERTURA_VISITAS = paraIndicador(INDICADOR_COBERTURA_VISITAS_API)

const COL = { nome: 0, meta: 3 }

describe('F6.11 — TabelaIndicadores: meta via API', () => {
  function renderizar(props: Partial<TabelaIndicadoresProps> = {}) {
    const onConfigurarIntegracao = props.onConfigurarIntegracao ?? vi.fn<(indicador: Indicador) => void>()
    render(
      <TabelaIndicadores
        indicadores={props.indicadores ?? [COBERTURA_VISITAS, PENDENTE, CONFIGURADO]}
        podeDefinirMeta
        podeVerHistorico
        podeAlterarSituacao
        podeExcluir
        podeConfigurarIntegracao={props.podeConfigurarIntegracao}
        onDefinirMeta={vi.fn()}
        onVerHistorico={vi.fn()}
        onAlterarSituacao={vi.fn()}
        onExcluir={vi.fn()}
        onConfigurarIntegracao={onConfigurarIntegracao}
      />,
    )
    return { onConfigurarIntegracao }
  }

  const tabela = () => screen.getByRole('table', { name: 'Indicadores' })

  function linha(nome: string): HTMLElement {
    const encontrada = within(tabela())
      .getAllByRole('row')
      .slice(1)
      .filter((l) => !l.classList.contains('tabela__detalhes'))
      .find((l) => within(within(l).getAllByRole('cell')[COL.nome]).queryByText(nome) !== null)
    if (!encontrada) throw new Error(`Linha "${nome}" não encontrada`)
    return encontrada
  }

  const celula = (nome: string, coluna: number) => within(linha(nome)).getAllByRole('cell')[coluna]
  const etiquetas = (elemento: HTMLElement) => [...elemento.querySelectorAll('.etiqueta')].map((e) => e.textContent?.trim())

  describe('etiqueta "Integração pendente (TI)"', () => {
    it('aparece (tom alerta) no indicador com a integração pendente', () => {
      renderizar()

      const etiqueta = within(celula('Faturamento com meta da TI', COL.nome)).getByText('Integração pendente (TI)')
      expect(etiqueta).toHaveClass('etiqueta--alerta')
      expect(etiquetas(celula('Faturamento com meta da TI', COL.nome))).toEqual(['Integração pendente (TI)'])
    })

    it('não aparece no indicador com a integração configurada nem nos de meta manual', () => {
      renderizar()

      expect(within(celula('Margem com meta da TI', COL.nome)).queryByText('Integração pendente (TI)')).not.toBeInTheDocument()
      expect(within(celula('Cobertura de visitas', COL.nome)).queryByText('Integração pendente (TI)')).not.toBeInTheDocument()
    })

    it('aparece também sem a permissão de configurar (o dado só chega ao Admin)', () => {
      renderizar({ podeConfigurarIntegracao: false })

      expect(within(celula('Faturamento com meta da TI', COL.nome)).getByText('Integração pendente (TI)')).toBeInTheDocument()
    })

    it('ordem: depois de "Criado automaticamente" e antes de "Componentes desativados" e "Inativo"', () => {
      const api: IndicadorApiFalso = {
        ...INDICADOR_META_API_PENDENTE_API,
        ativo: false,
        'criado automaticamente': true,
        'componentes desativados': true,
      }
      renderizar({ indicadores: [paraIndicador(api)] })

      expect(etiquetas(celula('Faturamento com meta da TI', COL.nome))).toEqual([
        'Criado automaticamente',
        'Integração pendente (TI)',
        'Componentes desativados',
        'Inativo',
      ])
    })
  })

  describe('coluna Meta', () => {
    it('indicador com meta via API mostra "Via API" (pendente ou configurado)', () => {
      renderizar()

      expect(celula('Faturamento com meta da TI', COL.meta)).toHaveTextContent('Via API')
      expect(celula('Margem com meta da TI', COL.meta)).toHaveTextContent('Via API')
    })

    it('indicador de meta manual continua com a meta formatada', () => {
      renderizar()

      expect(celula('Cobertura de visitas', COL.meta)).toHaveTextContent('85')
      expect(celula('Cobertura de visitas', COL.meta)).not.toHaveTextContent('Via API')
    })
  })

  describe('menu de ações', () => {
    it('com a permissão: "Preencher integração" (pendente) e "Configurações" (configurada), logo após "Ver detalhes"', async () => {
      const user = usuarioRapido()
      renderizar({ podeConfigurarIntegracao: true })

      expect(await itensDoMenuAcoes(user, rotuloAcoesIndicador('Faturamento com meta da TI'))).toEqual([
        'Ver detalhes',
        'Preencher integração',
        'Inativar',
        'Excluir',
      ])
      expect(await itensDoMenuAcoes(user, rotuloAcoesIndicador('Margem com meta da TI'))).toEqual([
        'Ver detalhes',
        'Configurações',
        'Inativar',
        'Excluir',
      ])
    })

    it('com a permissão, indicador de meta manual não tem "Configurações" nem "Preencher integração"', async () => {
      const user = usuarioRapido()
      renderizar({ podeConfigurarIntegracao: true })

      const itens = await itensDoMenuAcoes(user, rotuloAcoesIndicador('Cobertura de visitas'))
      expect(itens).not.toContain('Configurações')
      expect(itens).not.toContain('Preencher integração')
    })

    it.each([
      ['sem a prop (padrão false)', undefined],
      ['com podeConfigurarIntegracao false', false],
    ] as const)('%s, nenhum indicador mostra "Configurações" nem "Preencher integração"', async (_nome, pode) => {
      const user = usuarioRapido()
      renderizar({ podeConfigurarIntegracao: pode })

      for (const nome of ['Faturamento com meta da TI', 'Margem com meta da TI']) {
        const itens = await itensDoMenuAcoes(user, rotuloAcoesIndicador(nome))
        expect(itens).not.toContain('Configurações')
        expect(itens).not.toContain('Preencher integração')
      }
    })

    it('"Preencher integração" e "Configurações" chamam onConfigurarIntegracao com o indicador da linha', async () => {
      const user = usuarioRapido()
      const { onConfigurarIntegracao } = renderizar({ podeConfigurarIntegracao: true })

      await escolherAcao(user, rotuloAcoesIndicador('Faturamento com meta da TI'), 'Preencher integração')
      await escolherAcao(user, rotuloAcoesIndicador('Margem com meta da TI'), 'Configurações')

      expect(onConfigurarIntegracao).toHaveBeenCalledTimes(2)
      expect(onConfigurarIntegracao.mock.calls[0][0]).toMatchObject({ id: 10 })
      expect(onConfigurarIntegracao.mock.calls[1][0]).toMatchObject({ id: 11 })
    })
  })
})

/**
 * F6.11 — Listagem no contrato final da meta via API (RESPOSTA-FINAL-meta-via-api.md, seção 2.4, e
 * CONFIRMACAO-FRONT-meta-via-api.md — 10/11/2026).
 *
 * Etiquetas por `situacaoDaMetaViaApi` (para todos os perfis; no lugar da antiga "Integração pendente
 * (TI)", logo após as etiquetas de meta e antes de "Componentes desativados"/"Inativo"):
 * - `integracao_pendente` → "Integração pendente (TI)" (alerta) — só na fonte `integracao`; sem a
 *   situação (API anterior), vale `integracao.pendente`;
 * - `aguardando_consulta` → "Aguardando primeira consulta" (info);
 * - `erro` → "Erro na consulta da meta" (perigo);
 * - `sem_meta_no_mes` → "Sem meta no mês" (alerta);
 * - `ok` → sem etiqueta. "Meta pendente em N filiais" continua pelas `filiaisSemMeta`.
 * Tarefa do Bitrix (`tarefaBitrix`) como nos dados externos: texto "#N" ou "Aguardando envio ao Bitrix"
 * (`textoTarefaBitrix`) na coluna Nome, fora das etiquetas. Coluna Meta: "Via API".
 * Menu (só com `podeConfigurarIntegracao`): fonte `integracao` → "Preencher integração"/"Configurações"
 * (como antes); fonte `dado_externo` → "Ver integração do dado externo" (prop opcional
 * `onVerIntegracaoDadoExterno`), nunca "Preencher integração"/"Configurações".
 */
const API = [
  INDICADOR_COBERTURA_VISITAS_API,
  INDICADOR_META_API_PENDENTE_API,
  INDICADOR_META_API_CONFIGURADO_API,
  INDICADOR_META_DADO_EXTERNO_API,
  INDICADOR_META_SEM_META_NO_MES_API,
  INDICADOR_META_AGUARDANDO_API,
  INDICADOR_META_ERRO_API,
]
const INDICADORES: Indicador[] = API.map(paraIndicador)

describe('F6.11 — TabelaIndicadores: situação da meta via API, tarefa do Bitrix e integração do dado externo', () => {
  function renderizar(props: Partial<TabelaIndicadoresProps> = {}) {
    const onConfigurarIntegracao = vi.fn<(indicador: Indicador) => void>()
    const onVerIntegracaoDadoExterno = vi.fn<(indicador: Indicador) => void>()
    render(
      <TabelaIndicadores
        indicadores={INDICADORES}
        podeDefinirMeta
        podeVerHistorico
        podeAlterarSituacao
        podeExcluir
        podeConfigurarIntegracao
        onDefinirMeta={vi.fn()}
        onVerHistorico={vi.fn()}
        onAlterarSituacao={vi.fn()}
        onExcluir={vi.fn()}
        onConfigurarIntegracao={onConfigurarIntegracao}
        onVerIntegracaoDadoExterno={onVerIntegracaoDadoExterno}
        podeDefinirMetasPendentes
        onDefinirMetasPendentes={vi.fn()}
        {...props}
      />,
    )
    return { onConfigurarIntegracao, onVerIntegracaoDadoExterno }
  }

  const tabela = () => screen.getByRole('table', { name: 'Indicadores' })

  function linha(nome: string): HTMLElement {
    const encontrada = within(tabela())
      .getAllByRole('row')
      .slice(1)
      .filter((l) => !l.classList.contains('tabela__detalhes'))
      .find((l) => within(within(l).getAllByRole('cell')[COL.nome]).queryByText(nome) !== null)
    if (!encontrada) throw new Error(`Linha "${nome}" não encontrada`)
    return encontrada
  }

  const celula = (nome: string, coluna: number) => within(linha(nome)).getAllByRole('cell')[coluna]
  const etiquetas = (nome: string) => [...celula(nome, COL.nome).querySelectorAll('.etiqueta')].map((e) => e.textContent?.trim())

  describe('etiquetas por situação da meta via API', () => {
    it.each([
      ['Faturamento com meta da TI', ['Integração pendente (TI)']],
      ['Margem com meta da TI', []],
      ['Faturamento com meta do ERP', []],
      ['Volume Mann com meta do ERP', ['Meta pendente em 2 filiais', 'Sem meta no mês']],
      ['Novos clientes com meta da TI', ['Aguardando primeira consulta']],
      ['Cobertura com meta da TI', ['Erro na consulta da meta']],
    ])('%s → %j', (nome, esperadas) => {
      renderizar()

      expect(etiquetas(nome)).toEqual(esperadas)
    })

    it('tons: "Aguardando primeira consulta" info, "Erro na consulta da meta" perigo, "Sem meta no mês" alerta', () => {
      renderizar()

      expect(within(celula('Novos clientes com meta da TI', COL.nome)).getByText('Aguardando primeira consulta')).toHaveClass('etiqueta--info')
      expect(within(celula('Cobertura com meta da TI', COL.nome)).getByText('Erro na consulta da meta')).toHaveClass('etiqueta--perigo')
      expect(within(celula('Volume Mann com meta do ERP', COL.nome)).getByText('Sem meta no mês')).toHaveClass('etiqueta--alerta')
    })

    it('as etiquetas aparecem também sem a permissão de configurar (a situação chega a todos os perfis)', () => {
      renderizar({ podeConfigurarIntegracao: false })

      expect(etiquetas('Novos clientes com meta da TI')).toEqual(['Aguardando primeira consulta'])
      expect(etiquetas('Faturamento com meta da TI')).toEqual(['Integração pendente (TI)'])
    })

    it('fonte dado_externo nunca mostra "Integração pendente (TI)", mesmo com integracao.pendente', () => {
      const api: IndicadorApiFalso = { ...INDICADOR_META_DADO_EXTERNO_API, 'integracao pendente': true }
      renderizar({ indicadores: [paraIndicador(api)] })

      expect(etiquetas('Faturamento com meta do ERP')).toEqual([])
    })

    it('fonte integracao sem a situação (API anterior): "Integração pendente (TI)" pela integracao.pendente', () => {
      const api: IndicadorApiFalso = { ...INDICADOR_META_API_PENDENTE_API, 'situacao da meta via api': null }
      renderizar({ indicadores: [paraIndicador(api)] })

      expect(etiquetas('Faturamento com meta da TI')).toEqual(['Integração pendente (TI)'])
    })

    it('ordem: depois das etiquetas de meta e antes de "Componentes desativados" e "Inativo"', () => {
      const api: IndicadorApiFalso = { ...INDICADOR_META_ERRO_API, ativo: false, 'componentes desativados': true, 'filiais sem meta': ['101'] }
      renderizar({ indicadores: [paraIndicador(api)] })

      expect(etiquetas('Cobertura com meta da TI')).toEqual([
        'Meta pendente em 1 filial',
        'Erro na consulta da meta',
        'Componentes desativados',
        'Inativo',
      ])
    })
  })

  describe('tarefa do Bitrix', () => {
    it('"Aguardando envio ao Bitrix" (sem número) e "#N" (enviada) na coluna Nome, fora das etiquetas', () => {
      renderizar()

      expect(within(celula('Faturamento com meta da TI', COL.nome)).getByText('Aguardando envio ao Bitrix')).not.toHaveClass('etiqueta')
      expect(within(celula('Novos clientes com meta da TI', COL.nome)).getByText('#4521')).toBeInTheDocument()
      expect(within(celula('Cobertura com meta da TI', COL.nome)).getByText('#4522')).toBeInTheDocument()
    })

    it('sem tarefa (fonte dado_externo, integração configurada e meta manual), nada é exibido', () => {
      renderizar()

      for (const nome of ['Faturamento com meta do ERP', 'Margem com meta da TI', 'Cobertura de visitas']) {
        expect(within(celula(nome, COL.nome)).queryByText(/^#\d+$/)).not.toBeInTheDocument()
        expect(within(celula(nome, COL.nome)).queryByText('Aguardando envio ao Bitrix')).not.toBeInTheDocument()
      }
    })
  })

  it('coluna Meta: "Via API" nas duas fontes e em todas as situações', () => {
    renderizar()

    for (const indicador of API.slice(1)) {
      expect(celula(indicador.nome, COL.meta)).toHaveTextContent('Via API')
    }
  })

  describe('menu de ações', () => {
    it('Admin, fonte dado_externo: "Ver integração do dado externo" logo após "Ver detalhes", sem "Preencher integração"/"Configurações" nem "Definir metas pendentes"', async () => {
      const user = usuarioRapido()
      renderizar()

      expect(await itensDoMenuAcoes(user, rotuloAcoesIndicador('Faturamento com meta do ERP'))).toEqual([
        'Ver detalhes',
        'Ver integração do dado externo',
        'Inativar',
        'Excluir',
      ])
      expect(await itensDoMenuAcoes(user, rotuloAcoesIndicador('Volume Mann com meta do ERP'))).toEqual([
        'Ver detalhes',
        'Ver integração do dado externo',
        'Inativar',
        'Excluir',
      ])
    })

    it('Admin, fonte integracao: "Preencher integração" (pendente) ou "Configurações" (salva), sem "Ver integração do dado externo"', async () => {
      const user = usuarioRapido()
      renderizar()

      expect(await itensDoMenuAcoes(user, rotuloAcoesIndicador('Faturamento com meta da TI'))).toEqual([
        'Ver detalhes',
        'Preencher integração',
        'Inativar',
        'Excluir',
      ])
      for (const nome of ['Margem com meta da TI', 'Novos clientes com meta da TI', 'Cobertura com meta da TI']) {
        const itens = await itensDoMenuAcoes(user, rotuloAcoesIndicador(nome))
        expect(itens).toContain('Configurações')
        expect(itens).not.toContain('Ver integração do dado externo')
      }
    })

    it('fonte dado_externo com integracao.pendente não oferece "Preencher integração"', async () => {
      const user = usuarioRapido()
      renderizar({ indicadores: [paraIndicador({ ...INDICADOR_META_DADO_EXTERNO_API, 'integracao pendente': true })] })

      const itens = await itensDoMenuAcoes(user, rotuloAcoesIndicador('Faturamento com meta do ERP'))
      expect(itens).toContain('Ver integração do dado externo')
      expect(itens).not.toContain('Preencher integração')
      expect(itens).not.toContain('Configurações')
    })

    it('"Ver integração do dado externo" chama onVerIntegracaoDadoExterno com o indicador da linha', async () => {
      const user = usuarioRapido()
      const { onVerIntegracaoDadoExterno, onConfigurarIntegracao } = renderizar()

      await escolherAcao(user, rotuloAcoesIndicador('Faturamento com meta do ERP'), 'Ver integração do dado externo')

      expect(onVerIntegracaoDadoExterno).toHaveBeenCalledTimes(1)
      expect(onVerIntegracaoDadoExterno.mock.calls[0][0]).toMatchObject({ id: 12, fonteDaMeta: 'dado_externo' })
      expect(onConfigurarIntegracao).not.toHaveBeenCalled()
    })

    it('sem a permissão (Validador), nenhuma ação de integração em nenhuma fonte', async () => {
      const user = usuarioRapido()
      renderizar({ podeConfigurarIntegracao: false })

      for (const nome of ['Faturamento com meta do ERP', 'Faturamento com meta da TI', 'Novos clientes com meta da TI']) {
        const itens = await itensDoMenuAcoes(user, rotuloAcoesIndicador(nome))
        expect(itens).not.toContain('Ver integração do dado externo')
        expect(itens).not.toContain('Preencher integração')
        expect(itens).not.toContain('Configurações')
      }
    })
  })
})

/**
 * F6.11 — Listagem com o executor das integrações (fase 2: `docs/backend/FRONT-meta-via-api-fase2.md` e
 * `docs/backend/API (27).md`, seção "Executor das integrações" — 11/11/2026).
 *
 * Detalhes do indicador ("Ver detalhes"), só com `podeConfigurarIntegracao` (Admin — só ele recebe os
 * dados) e só na fonte `integracao` (`usaIntegracaoDoIndicador`), depois de "Filiais sem meta" e antes
 * de "Cadastro":
 * - par "Última consulta": `integracao.ultimaConsultaEm` como "dd/mm/aaaa hh:mm" (`formatarDataHora`) ou
 *   "Nenhuma consulta ainda" quando `null`;
 * - par "Erro da última consulta": o texto de `integracao.erroUltimaConsulta`, só quando não é `null`.
 * Sem a permissão (Validador), na fonte `dado_externo` e na meta manual, nenhum dos dois aparece.
 *
 * Etiquetas: a fonte `integracao` com `filiaisSemMeta` não vazia (depois da primeira consulta) mostra
 * "Meta pendente em N filiais" como as demais (situação `ok` sem etiqueta própria). "Definir metas
 * pendentes" continua fora do menu dos indicadores `terceiro` (F6.12).
 */
const API_EXECUTOR: IndicadorApiFalso[] = [
  INDICADOR_COBERTURA_VISITAS_API,
  INDICADOR_META_API_PENDENTE_API,
  INDICADOR_META_DADO_EXTERNO_API,
  INDICADOR_META_AGUARDANDO_API,
  INDICADOR_META_CONSULTADO_API,
  INDICADOR_META_ERRO_CONSULTA_API,
]

const INDICADORES_EXECUTOR: Indicador[] = API_EXECUTOR.map(paraIndicador)
const COL_EXECUTOR = { nome: 0 }
const ULTIMA = 'Última consulta'
const ERRO = 'Erro da última consulta'

describe('F6.11 — TabelaIndicadores: última consulta e erro da consulta da meta (executor)', () => {
  function renderizar(props: Partial<TabelaIndicadoresProps> = {}) {
    render(
      <TabelaIndicadores
        indicadores={INDICADORES_EXECUTOR}
        podeDefinirMeta
        podeVerHistorico
        podeAlterarSituacao
        podeExcluir
        podeConfigurarIntegracao
        onDefinirMeta={vi.fn()}
        onVerHistorico={vi.fn()}
        onAlterarSituacao={vi.fn()}
        onExcluir={vi.fn()}
        onConfigurarIntegracao={vi.fn()}
        onVerIntegracaoDadoExterno={vi.fn()}
        podeDefinirMetasPendentes
        onDefinirMetasPendentes={vi.fn()}
        {...props}
      />,
    )
  }

  const tabela = () => screen.getByRole('table', { name: 'Indicadores' })

  function linha(nome: string): HTMLElement {
    const encontrada = within(tabela())
      .getAllByRole('row')
      .slice(1)
      .filter((l) => !l.classList.contains('tabela__detalhes'))
      .find((l) => within(within(l).getAllByRole('cell')[COL_EXECUTOR.nome]).queryByText(nome) !== null)
    if (!encontrada) throw new Error(`Linha "${nome}" não encontrada`)
    return encontrada
  }

  const celula = (nome: string, coluna: number) => within(linha(nome)).getAllByRole('cell')[coluna]
  const etiquetas = (nome: string) => [...celula(nome, COL_EXECUTOR.nome).querySelectorAll('.etiqueta')].map((e) => e.textContent?.trim())

  async function verDetalhes(user: Usuario, nome: string): Promise<HTMLElement> {
    await escolherAcao(user, rotuloAcoesIndicador(nome), 'Ver detalhes')
    const proxima = linha(nome).nextElementSibling as HTMLElement | null
    if (!proxima || !proxima.classList.contains('tabela__detalhes')) throw new Error(`Detalhes de "${nome}" não foram abertos`)
    return proxima
  }

  function valorDetalhe(detalhes: HTMLElement, rotulo: string): HTMLElement {
    const termo = within(detalhes).getByText(rotulo, { selector: 'dt' })
    const valor = termo.nextElementSibling as HTMLElement | null
    expect(valor?.tagName).toBe('DD')
    return valor as HTMLElement
  }

  const rotulosDosDetalhes = (detalhes: HTMLElement) => [...detalhes.querySelectorAll('dt')].map((dt) => dt.textContent?.trim())

  describe('detalhes (Admin)', () => {
    it('fonte integracao consultada: "Última consulta" dd/mm/aaaa hh:mm, sem "Erro da última consulta"', async () => {
      const user = usuarioRapido()
      renderizar()

      const detalhes = await verDetalhes(user, 'Ticket com meta da TI')

      expect(valorDetalhe(detalhes, ULTIMA)).toHaveTextContent(/^11\/11\/2026 02:30$/)
      expect(within(detalhes).queryByText(ERRO, { selector: 'dt' })).not.toBeInTheDocument()
    })

    it('fonte integracao com erro: "Última consulta" do último sucesso e "Erro da última consulta" com o texto do back-end', async () => {
      const user = usuarioRapido()
      renderizar()

      const detalhes = await verDetalhes(user, 'Positivação com meta da TI')

      expect(valorDetalhe(detalhes, ULTIMA)).toHaveTextContent(/^10\/11\/2026 02:30$/)
      expect(valorDetalhe(detalhes, ERRO)).toHaveTextContent(ERRO_ULTIMA_CONSULTA_META)
    })

    it.each([['Novos clientes com meta da TI'], ['Faturamento com meta da TI']])(
      'fonte integracao sem consulta (%s): "Última consulta" com "Nenhuma consulta ainda"',
      async (nome) => {
        const user = usuarioRapido()
        renderizar()

        const detalhes = await verDetalhes(user, nome)

        expect(valorDetalhe(detalhes, ULTIMA)).toHaveTextContent(/^Nenhuma consulta ainda$/)
        expect(within(detalhes).queryByText(ERRO, { selector: 'dt' })).not.toBeInTheDocument()
      },
    )

    it('ordem: depois de "Filiais sem meta" e antes de "Cadastro"', async () => {
      const user = usuarioRapido()
      const comErroEFiliais = paraIndicador({ ...INDICADOR_META_ERRO_CONSULTA_API, 'filiais sem meta': ['101'] })
      renderizar({ indicadores: [comErroEFiliais] })

      const detalhes = await verDetalhes(user, 'Positivação com meta da TI')

      expect(rotulosDosDetalhes(detalhes)).toEqual(['Descrição', 'Tipos', 'Filiais sem meta', ULTIMA, ERRO, 'Cadastro'])
    })

    it('fonte dado_externo e meta manual não mostram "Última consulta" nem "Erro da última consulta"', async () => {
      const user = usuarioRapido()
      renderizar()

      for (const nome of ['Faturamento com meta do ERP', 'Cobertura de visitas']) {
        const detalhes = await verDetalhes(user, nome)
        expect(within(detalhes).queryByText(ULTIMA, { selector: 'dt' })).not.toBeInTheDocument()
        expect(within(detalhes).queryByText(ERRO, { selector: 'dt' })).not.toBeInTheDocument()
      }
    })
  })

  it('sem podeConfigurarIntegracao (Validador): os detalhes não mostram "Última consulta" nem "Erro da última consulta"', async () => {
    const user = usuarioRapido()
    renderizar({
      podeConfigurarIntegracao: false,
      indicadores: [INDICADOR_META_CONSULTADO_API, INDICADOR_META_ERRO_CONSULTA_API].map(comoValidadorRecebe).map(paraIndicador),
    })

    for (const nome of ['Ticket com meta da TI', 'Positivação com meta da TI']) {
      const detalhes = await verDetalhes(user, nome)
      expect(within(detalhes).queryByText(ULTIMA, { selector: 'dt' })).not.toBeInTheDocument()
      expect(within(detalhes).queryByText(ERRO, { selector: 'dt' })).not.toBeInTheDocument()
      expect(within(detalhes).queryByText('Nenhuma consulta ainda')).not.toBeInTheDocument()
    }
  })

  describe('etiquetas e menu da fonte integracao depois da primeira consulta', () => {
    it('situação ok com filiais sem meta: só "Meta pendente em 2 filiais"; com erro: "Erro na consulta da meta"', () => {
      renderizar()

      expect(etiquetas('Ticket com meta da TI')).toEqual(['Meta pendente em 2 filiais'])
      expect(etiquetas('Positivação com meta da TI')).toEqual(['Erro na consulta da meta'])
    })

    it('a etiqueta de pendência aparece também para o Validador (filiais sem meta chegam a todos os perfis)', () => {
      renderizar({ podeConfigurarIntegracao: false, indicadores: [paraIndicador(comoValidadorRecebe(INDICADOR_META_CONSULTADO_API))] })

      expect(etiquetas('Ticket com meta da TI')).toEqual(['Meta pendente em 2 filiais'])
    })

    it('"Definir metas pendentes" não aparece para indicador terceiro com filiais sem meta', async () => {
      const user = usuarioRapido()
      renderizar()

      expect(await itensDoMenuAcoes(user, rotuloAcoesIndicador('Ticket com meta da TI'))).toEqual([
        'Ver detalhes',
        'Configurações',
        'Inativar',
        'Excluir',
      ])
    })
  })
})
