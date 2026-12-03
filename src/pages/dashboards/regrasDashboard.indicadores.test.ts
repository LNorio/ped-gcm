import { describe, expect, it } from 'vitest'
import { paraDadoExterno, paraIndicador } from '../../services/adaptadores'
import { DADO_VENDAS_ZONA_API, dadosExternosParaDashboardApi, indicadoresParaDashboardApi } from '../../test/dashboardsFalsos'
import type { Indicador } from '../../types/dominio'
import { motivoIndisponibilidade, somarPontos, textoTotalPontos } from './regrasDashboard'
import {
  INDICADOR_META_AGUARDANDO_API,
  INDICADOR_META_API_CONFIGURADO_API,
  INDICADOR_META_API_PENDENTE_API,
  INDICADOR_META_CONSULTADO_API,
  INDICADOR_META_DADO_EXTERNO_API,
  INDICADOR_META_ERRO_API,
  INDICADOR_META_ERRO_CONSULTA_API,
  INDICADOR_META_SEM_META_NO_MES_API,
  type IndicadorApiFalso,
} from '../../test/indicadoresFalsos'

const INDICADORES = indicadoresParaDashboardApi().map(paraIndicador)
const DADOS_EXTERNOS = dadosExternosParaDashboardApi().map(paraDadoExterno)
const porNome = (nome: string): Indicador => INDICADORES.find((indicador) => indicador.nome === nome)!

const ZONA = 'Dado externo por Zona de venda não é aceito em dashboard por filiais'
const COLABORADOR = 'Dado externo por Colaborador não é aceito em dashboard por filiais'

describe('F7.6 — Regras dos indicadores do dashboard (RF-51, RF-52, RF-53, RN-15)', () => {
  describe('motivoIndisponibilidade(indicador, tipoVinculo, dadosExternos)', () => {
    it.each([
      ['Cobertura de visitas', null],
      ['Faturamento líquido mensal', null],
      ['Rotinas financeiras em dia', 'Componente desativado'],
      ['Custo de frete por entrega', 'Componente desativado'],
      ['Cobertura da carteira', 'Componente desativado'],
      ['Devoluções de venda', 'Meta a definir'],
      ['Capacitação', 'Indicador inativo'],
    ])('%s → %s (RF-52)', (nome, motivo) => {
      for (const tipo of ['', 'filiais', 'cargos', 'colaboradores'] as const) {
        expect(motivoIndisponibilidade(porNome(nome), tipo, DADOS_EXTERNOS)).toBe(motivo)
      }
    })

    it('mais de um motivo: inativo prevalece sobre componente desativado, que prevalece sobre meta a definir', () => {
      const capacitacao = porNome('Capacitação')
      const rotinas = porNome('Rotinas financeiras em dia')

      expect(motivoIndisponibilidade({ ...capacitacao, componentesDesativados: true, metaADefinir: true }, 'cargos', DADOS_EXTERNOS)).toBe(
        'Indicador inativo',
      )
      expect(motivoIndisponibilidade({ ...rotinas, metaADefinir: true }, 'cargos', DADOS_EXTERNOS)).toBe('Componente desativado')
    })

    it('dado externo por Zona de venda: indisponível só em dashboard por filiais (RF-53)', () => {
      const vendasZona = porNome('Vendas por zona')

      expect(motivoIndisponibilidade(vendasZona, 'filiais', DADOS_EXTERNOS)).toBe(ZONA)
      expect(motivoIndisponibilidade(vendasZona, 'cargos', DADOS_EXTERNOS)).toBeNull()
      expect(motivoIndisponibilidade(vendasZona, 'colaboradores', DADOS_EXTERNOS)).toBeNull()
      expect(motivoIndisponibilidade(vendasZona, '', DADOS_EXTERNOS)).toBeNull()
    })

    it('dado externo por Colaborador: indisponível em dashboard por filiais (RF-53)', () => {
      const dados = DADOS_EXTERNOS.map((dado) => (dado.id === DADO_VENDAS_ZONA_API.id ? { ...dado, referencia: 'colaborador' as const } : dado))

      expect(motivoIndisponibilidade(porNome('Vendas por zona'), 'filiais', dados)).toBe(COLABORADOR)
    })

    it('dado externo por Filial é aceito em dashboard por filiais', () => {
      expect(motivoIndisponibilidade(porNome('Faturamento líquido mensal'), 'filiais', DADOS_EXTERNOS)).toBeNull()
    })

    it('dado externo que não está na lista recebida não bloqueia (sem referência conhecida)', () => {
      expect(motivoIndisponibilidade(porNome('Vendas por zona'), 'filiais', [])).toBeNull()
    })
  })

  describe('somarPontos(textos)', () => {
    it('soma os pontos digitados em pt-BR, ignorando vazios, inválidos, zero e negativos', () => {
      expect(somarPontos(['40', '60,5', '', 'abc', '0', '-3'])).toBe(100.5)
    })

    it('arredonda a soma em duas casas (sem erro de ponto flutuante)', () => {
      expect(somarPontos(['0,1', '0,2'])).toBe(0.3)
      expect(somarPontos([])).toBe(0)
    })
  })

  describe('textoTotalPontos(soma, maximo) — o formulário mostra o total e quanto falta ou excede (RF-51)', () => {
    it.each([
      [0, null, 'Informe a pontuação base máxima'],
      [50, 0, 'Informe a pontuação base máxima'],
      [100, 100, 'Total correto: 100 pts'],
      [90, 100, 'Faltam 10 pts para 100'],
      [110, 100, 'Excedeu 10 pts — o total deve ser 100'],
      [90.5, 90.5, 'Total correto: 90,50 pts'],
      [40.25, 90.5, 'Faltam 50,25 pts para 90,50'],
      [1250, 1000, 'Excedeu 250 pts — o total deve ser 1.000'],
    ])('soma %s e máximo %s → "%s"', (soma, maximo, texto) => {
      expect(textoTotalPontos(soma, maximo)).toBe(texto)
    })
  })
})

/**
 * F7.6 — Indicadores com meta via API no dashboard (contrato final: RESPOSTA-FINAL-meta-via-api.md,
 * seção 2.6, e CONFIRMACAO-FRONT-meta-via-api.md — 10/11/2026).
 *
 * `motivoIndisponibilidade` ganha, depois de "Meta a definir" e antes da regra RF-53, a regra da meta
 * via API: na fonte `integracao` o indicador só entra com a integração salva e meta no mês aberto
 * (situação `ok`); senão fica indisponível com o motivo:
 * - `integracao_pendente` (ou, sem a situação, `integracao.pendente`) → "Integração da meta pendente";
 * - `aguardando_consulta` → "Aguardando a primeira consulta da meta";
 * - `erro` → "Erro na consulta da meta".
 * A fonte `dado_externo` entra normalmente (`ok` ou `sem_meta_no_mes`: filial sem meta fica sem
 * atingimento).
 *
 * Executor das integrações (fase 2 — FRONT-meta-via-api-fase2.md e API (27).md, 11/11/2026): a fonte
 * `integracao` só entra no dashboard com meta no mês aberto. Decisão: **nenhuma regra local nova** —
 * situação `ok` continua disponível mesmo com `filiaisSemMeta` (inclusive todas as filiais do vínculo);
 * quem decide é o back-end, que recusa com 400 ("...ainda nao tem meta no mes aberto (a consulta nao
 * trouxe meta)..."), exibido no alerta do diálogo. A situação `erro` continua indisponível.
 */
const motivo = (api: IndicadorApiFalso, tipo: Parameters<typeof motivoIndisponibilidade>[1] = 'cargos') =>
  motivoIndisponibilidade(paraIndicador(api), tipo, DADOS_EXTERNOS)

const PENDENTE = 'Integração da meta pendente'
const AGUARDANDO = 'Aguardando a primeira consulta da meta'
const ERRO = 'Erro na consulta da meta'

describe('F7.6 — motivoIndisponibilidade: indicadores com meta via API', () => {
  it.each<[string, IndicadorApiFalso, string]>([
    ['integracao_pendente', INDICADOR_META_API_PENDENTE_API, PENDENTE],
    ['aguardando_consulta', INDICADOR_META_AGUARDANDO_API, AGUARDANDO],
    ['erro', INDICADOR_META_ERRO_API, ERRO],
  ])('fonte integracao, situação %s → indisponível em qualquer vínculo', (_situacao, api, esperado) => {
    for (const tipo of ['', 'filiais', 'cargos', 'colaboradores'] as const) {
      expect(motivo(api, tipo)).toBe(esperado)
    }
  })

  it('fonte integracao, situação ok → disponível', () => {
    expect(motivo(INDICADOR_META_API_CONFIGURADO_API)).toBeNull()
  })

  it('fonte integracao sem a situação (API anterior): integracao.pendente → "Integração da meta pendente"; configurada → disponível', () => {
    expect(motivo({ ...INDICADOR_META_API_PENDENTE_API, 'situacao da meta via api': null })).toBe(PENDENTE)
    expect(motivo({ ...INDICADOR_META_API_CONFIGURADO_API, 'situacao da meta via api': null })).toBeNull()
  })

  it.each<[string, IndicadorApiFalso]>([
    ['ok', INDICADOR_META_DADO_EXTERNO_API],
    ['sem_meta_no_mes', INDICADOR_META_SEM_META_NO_MES_API],
  ])('fonte dado_externo, situação %s → disponível (entra normalmente)', (_situacao, api) => {
    expect(motivo(api)).toBeNull()
    expect(motivo(api, 'filiais')).toBeNull()
  })

  it('executor: fonte integracao consultada (ok) com filiais sem meta no mês aberto → disponível (sem regra local; o back-end decide)', () => {
    for (const tipo of ['', 'filiais', 'cargos', 'colaboradores'] as const) {
      expect(motivo(INDICADOR_META_CONSULTADO_API, tipo)).toBeNull()
    }
  })

  it('executor: fonte integracao ok sem meta em nenhuma das filiais (todas em filiais sem meta) → continua disponível', () => {
    const todasSemMeta: IndicadorApiFalso = { ...INDICADOR_META_CONSULTADO_API, 'filiais sem meta': ['100', '101', '102', '200', '305'] }

    expect(motivo(todasSemMeta, 'filiais')).toBeNull()
  })

  it('executor: fonte integracao com erro na última consulta (com data do último sucesso) → "Erro na consulta da meta"', () => {
    expect(motivo(INDICADOR_META_ERRO_CONSULTA_API)).toBe(ERRO)
  })

  it('prioridade: inativo e componente desativado vêm antes do motivo da meta via API', () => {
    expect(motivo({ ...INDICADOR_META_AGUARDANDO_API, ativo: false })).toBe('Indicador inativo')
    expect(motivo({ ...INDICADOR_META_AGUARDANDO_API, 'componentes desativados': true })).toBe('Componente desativado')
  })

  it('prioridade: o motivo da meta via API vem antes da regra RF-53 (dado externo por Zona de venda em dashboard por filiais)', () => {
    const porZona: IndicadorApiFalso = {
      ...INDICADOR_META_API_PENDENTE_API,
      composicao: { tipo: 'dado_externo', itens: [{ id: 20, nome: 'Vendas por zona (dado externo)', ativo: true }] },
    }

    expect(motivo(porZona, 'filiais')).toBe(PENDENTE)
  })
})
