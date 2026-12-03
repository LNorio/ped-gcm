import { describe, expect, it } from 'vitest'
import { comoValidadorRecebe, ENTRADA_INTEGRACAO_DADO_FATURAMENTO, ENTRADA_META_VIA_API, ERRO_ULTIMA_CONSULTA_META, INDICADOR_COBERTURA_VISITAS_API, INDICADOR_META_AGUARDANDO_API, INDICADOR_META_API_CONFIGURADO_API, INDICADOR_META_API_PENDENTE_API, INDICADOR_META_COM_COMPETENCIA_API, INDICADOR_META_CONSULTADO_API, INDICADOR_META_DADO_EXTERNO_API, INDICADOR_META_ERRO_API, INDICADOR_META_ERRO_CONSULTA_API, INDICADOR_META_SAIDA_ANTIGA_API, INDICADOR_META_SEM_META_NO_MES_API, type IndicadorApiFalso, MAPEAMENTO_META_VIA_API, SAIDA_INTEGRACAO_DADO_FATURAMENTO, SAIDA_META_COM_COMPETENCIA, SAIDA_META_VIA_API, SAIDA_META_VIA_API_ANTIGA, tarefaMetaApi, ULTIMA_CONSULTA_META_ANTERIOR_EM, ULTIMA_CONSULTA_META_EM, URL_INTEGRACAO_DADO_FATURAMENTO, URL_META_VIA_API } from '../test/indicadoresFalsos'
import type { NovoIndicador } from '../types/dominio'
import { type IndicadorApi, paraCorpoNovoIndicador, paraIndicador } from './adaptadores'

/**
 * F6.11 — Meta buscada via API (proposta de contrato, seção 5 de
 * `docs/propostas-backend/PROPOSTA-meta-por-filial.md`):
 * - listagem (Admin): `identificador`, `url`, `parametros de saida`, `parametros de entrada`,
 *   `variaveis usadas`, `integracao pendente`, `integracao alterada em/por`. No domínio, esses campos
 *   ficam agrupados em `Indicador.integracao`, presente **só** quando `origem da meta = terceiro`
 *   (ausente/`undefined` nos indicadores de meta manual — por isso os indicadores atuais não mudam);
 * - cadastro com "Buscar metas via API": `NovoIndicador.origemDaMeta = 'terceiro'` → corpo com
 *   `"origem da meta": "terceiro"`, sem `meta` nem `metas por filial` e com `"meta editavel": false`.
 *   Contrato final (RESPOSTA-FINAL-meta-via-api.md, 10/11/2026): também `"fonte da meta"`, que sem
 *   `fonteDaMeta` assume `integracao` (ver `adaptadores.fonteDaMeta.test.ts`).
 */
describe('F6.11 — Meta via API: adaptadores (paraIndicador e paraCorpoNovoIndicador)', () => {
  describe('paraIndicador', () => {
    it('indicador com meta via API e integração configurada: origemDaMeta "terceiro" e integracao com os campos salvos', () => {
      const indicador = paraIndicador(INDICADOR_META_API_CONFIGURADO_API as IndicadorApi)

      expect(indicador.origemDaMeta).toBe('terceiro')
      expect(indicador.meta).toBeNull()
      expect(indicador.integracao).toEqual({
        identificador: 'META_MARGEM',
        url: URL_META_VIA_API,
        parametrosSaida: SAIDA_META_VIA_API,
        parametrosEntrada: ENTRADA_META_VIA_API,
        // Saída sem mapeamento (11/11/2026): "mapeamento da saida" da listagem é ignorado (sem mapeamentoSaida).
        variaveisUsadas: ['competencia', 'empresas'],
        pendente: false,
        alteradaEm: '2026-11-10 09:00:00',
        alteradaPor: 'Equipe TI',
        ultimaConsultaEm: null,
        erroUltimaConsulta: null,
      })
    })

    it('integração pendente: campos vazios (null / []) e pendente true', () => {
      const indicador = paraIndicador(INDICADOR_META_API_PENDENTE_API as IndicadorApi)

      expect(indicador.integracao).toEqual({
        identificador: null,
        url: null,
        parametrosSaida: null,
        parametrosEntrada: null,
        variaveisUsadas: [],
        pendente: true,
        alteradaEm: null,
        alteradaPor: null,
        ultimaConsultaEm: null,
        erroUltimaConsulta: null,
      })
    })

    it('origem "terceiro" sem os campos da integração (Validador, API atual): integracao com null, [] e pendente false', () => {
      const semCampos: IndicadorApiFalso = { ...INDICADOR_META_API_PENDENTE_API }
      delete semCampos.identificador
      delete semCampos.url
      delete semCampos['parametros de saida']
      delete semCampos['parametros de entrada']
      delete semCampos['mapeamento da saida']
      delete semCampos['variaveis usadas']
      delete semCampos['integracao pendente']
      delete semCampos['integracao alterada em']
      delete semCampos['integracao alterada por']

      const indicador = paraIndicador(semCampos as IndicadorApi)

      expect(indicador.integracao).toEqual({
        identificador: null,
        url: null,
        parametrosSaida: null,
        parametrosEntrada: null,
        variaveisUsadas: [],
        pendente: false,
        alteradaEm: null,
        alteradaPor: null,
        ultimaConsultaEm: null,
        erroUltimaConsulta: null,
      })
    })

    it('"variaveis usadas" null vira []', () => {
      const indicador = paraIndicador({ ...INDICADOR_META_API_CONFIGURADO_API, 'variaveis usadas': null } as IndicadorApi)

      expect(indicador.integracao?.variaveisUsadas).toEqual([])
    })

    it('indicador de meta manual não tem integracao (undefined), mesmo que a API traga campos da integração', () => {
      expect(paraIndicador(INDICADOR_COBERTURA_VISITAS_API as IndicadorApi).integracao).toBeUndefined()
      expect(
        paraIndicador({ ...INDICADOR_COBERTURA_VISITAS_API, url: URL_META_VIA_API, 'integracao pendente': true } as IndicadorApi)
          .integracao,
      ).toBeUndefined()
    })
  })

  describe('paraCorpoNovoIndicador', () => {
    it('origemDaMeta "terceiro" com dado externo: "origem da meta" terceiro, sem meta nem metas por filial e "meta editavel" false', () => {
      const dados: NovoIndicador = {
        nome: 'Atingimento de faturamento',
        descricao: null,
        origemDaMeta: 'terceiro',
        sentido: 'maior_melhor',
        metaEditavel: false,
        dadoExterno: 42,
      }

      const corpo = paraCorpoNovoIndicador(dados)

      expect(corpo).toEqual({
        nome: 'Atingimento de faturamento',
        descricao: null,
        'origem da meta': 'terceiro',
        'fonte da meta': 'integracao',
        sentido: 'maior_melhor',
        'meta editavel': false,
        'dado externo': 42,
      })
      expect(corpo).not.toHaveProperty('meta')
      expect(corpo).not.toHaveProperty('metas por filial')
    })

    it('origemDaMeta "terceiro" com apontamentos: mantém apontamentos e calculo', () => {
      const corpo = paraCorpoNovoIndicador({
        nome: 'Rotinas com meta da TI',
        descricao: 'Meta vinda da TI.',
        origemDaMeta: 'terceiro',
        sentido: 'menor_melhor',
        metaEditavel: false,
        apontamentos: [5, 7],
        calculo: 'media',
      })

      expect(corpo).toEqual({
        nome: 'Rotinas com meta da TI',
        descricao: 'Meta vinda da TI.',
        'origem da meta': 'terceiro',
        'fonte da meta': 'integracao',
        sentido: 'menor_melhor',
        'meta editavel': false,
        apontamentos: [5, 7],
        calculo: 'media',
      })
    })

    it('com origemDaMeta "terceiro", "meta editavel" vai sempre false e meta/metasPorFilial informados são ignorados', () => {
      const corpo = paraCorpoNovoIndicador({
        nome: 'Faturamento',
        descricao: null,
        origemDaMeta: 'terceiro',
        meta: 10,
        metasPorFilial: [{ filial: '100', meta: 5 }],
        sentido: 'maior_melhor',
        metaEditavel: true,
        dadoExterno: 1,
      })

      expect(corpo['meta editavel']).toBe(false)
      expect(corpo).not.toHaveProperty('meta')
      expect(corpo).not.toHaveProperty('metas por filial')
      expect(corpo['origem da meta']).toBe('terceiro')
    })

    it('sem origemDaMeta (meta digitada) continua com "origem da meta" manual e a meta', () => {
      const corpo = paraCorpoNovoIndicador({
        nome: 'Faturamento',
        descricao: null,
        meta: 1500.5,
        sentido: 'maior_melhor',
        metaEditavel: true,
        dadoExterno: 1,
      })

      expect(corpo).toMatchObject({ 'origem da meta': 'manual', meta: 1500.5, 'meta editavel': true })
    })
  })
})

/**
 * F6.11 — Contrato final da meta via API (`docs/propostas-backend/RESPOSTA-FINAL-meta-via-api.md`,
 * seções 2.1 e 2.4, confirmado em `CONFIRMACAO-FRONT-meta-via-api.md` — 10/11/2026).
 *
 * `paraIndicador` (só nos indicadores com `origem da meta = terceiro`; nos de meta manual os quatro
 * campos ficam `undefined`, para não mudar os indicadores atuais):
 * - `fonteDaMeta` ← `"fonte da meta"` (`dado_externo` | `integracao`); ausente/`null` → `integracao`
 *   (comportamento anterior da F6.11: meta via integração do indicador);
 * - `situacaoDaMetaViaApi` ← `"situacao da meta via api"`; ausente → `null`;
 * - `tarefaBitrix` ← `tarefa` (`{ titulo, status, "id bitrix" }`, mesmo formato do dado externo; número
 *   em texto só com dígitos vira número; `"id bitrix"` `null` = aguardando envio); ausente → `null`;
 * - `integracaoDoDadoExterno` ← `"integracao do dado externo"` (só a fonte `dado_externo`, Admin);
 *   ausente → `null`; sempre `null` na fonte `integracao`.
 *
 * `paraCorpoNovoIndicador` com `origemDaMeta: 'terceiro'`: `"fonte da meta"` = `fonteDaMeta`
 * (ausente → `integracao`), `"meta editavel": false`, sem meta.
 */
describe('F6.11 — Meta via API, contrato final: adaptadores (fonte da meta, situação, tarefa)', () => {
  const converter = (api: IndicadorApiFalso) => paraIndicador(api as IndicadorApi)

  describe('paraIndicador', () => {
    it('fonte dado_externo: fonteDaMeta, situação ok, sem tarefa e a integração do dado externo (só leitura)', () => {
      const indicador = converter(INDICADOR_META_DADO_EXTERNO_API)

      expect(indicador.origemDaMeta).toBe('terceiro')
      expect(indicador.fonteDaMeta).toBe('dado_externo')
      expect(indicador.situacaoDaMetaViaApi).toBe('ok')
      expect(indicador.tarefaBitrix).toBeNull()
      expect(indicador.integracaoDoDadoExterno).toEqual({
        identificador: 'FATURAMENTO',
        url: URL_INTEGRACAO_DADO_FATURAMENTO,
        parametrosSaida: SAIDA_INTEGRACAO_DADO_FATURAMENTO,
        parametrosEntrada: ENTRADA_INTEGRACAO_DADO_FATURAMENTO,
      })
      expect(indicador.meta).toBeNull()
      expect(indicador.metaADefinir).toBe(false)
    })

    it('fonte dado_externo sem meta no mês: situação sem_meta_no_mes e as filiais sem meta', () => {
      const indicador = converter(INDICADOR_META_SEM_META_NO_MES_API)

      expect(indicador.situacaoDaMetaViaApi).toBe('sem_meta_no_mes')
      expect(indicador.filiaisSemMeta).toEqual(['101', '102'])
    })

    it.each([
      ['integracao_pendente', INDICADOR_META_API_PENDENTE_API],
      ['ok', INDICADOR_META_API_CONFIGURADO_API],
      ['aguardando_consulta', INDICADOR_META_AGUARDANDO_API],
      ['erro', INDICADOR_META_ERRO_API],
    ] as const)('fonte integracao: situação %s e integracaoDoDadoExterno null', (situacao, api) => {
      const indicador = converter(api)

      expect(indicador.fonteDaMeta).toBe('integracao')
      expect(indicador.situacaoDaMetaViaApi).toBe(situacao)
      expect(indicador.integracaoDoDadoExterno).toBeNull()
    })

    it('tarefa aguardando envio ("id bitrix" null): { id: null, status, titulo }', () => {
      expect(converter(INDICADOR_META_API_PENDENTE_API).tarefaBitrix).toEqual({
        id: null,
        status: 'aguardando_envio',
        titulo: '[PED] Integração da meta: Faturamento com meta da TI',
      })
    })

    it('tarefa enviada: "id bitrix" número ou texto só com dígitos vira número', () => {
      expect(converter(INDICADOR_META_AGUARDANDO_API).tarefaBitrix).toEqual({
        id: 4521,
        status: 'aberta',
        titulo: '[PED] Integração da meta: Novos clientes com meta da TI',
      })
      expect(converter(INDICADOR_META_ERRO_API).tarefaBitrix).toMatchObject({ id: 4522, status: 'concluida' })
    })

    it('sem "fonte da meta" (indicador terceiro anterior ao contrato final): fonteDaMeta integracao, situação e tarefa null', () => {
      const semCampos: IndicadorApiFalso = { ...INDICADOR_META_API_PENDENTE_API }
      delete semCampos['fonte da meta']
      delete semCampos['situacao da meta via api']
      delete semCampos.tarefa

      const indicador = converter(semCampos)

      expect(indicador.fonteDaMeta).toBe('integracao')
      expect(indicador.situacaoDaMetaViaApi).toBeNull()
      expect(indicador.tarefaBitrix).toBeNull()
      expect(indicador.integracaoDoDadoExterno).toBeNull()
    })

    it('"fonte da meta" null também vira integracao', () => {
      expect(converter({ ...INDICADOR_META_API_PENDENTE_API, 'fonte da meta': null }).fonteDaMeta).toBe('integracao')
    })

    it('fonte dado_externo sem "integracao do dado externo" (Validador): integracaoDoDadoExterno null', () => {
      const semIntegracao: IndicadorApiFalso = { ...INDICADOR_META_DADO_EXTERNO_API }
      delete semIntegracao['integracao do dado externo']

      expect(converter(semIntegracao).integracaoDoDadoExterno).toBeNull()
    })

    it('fonte integracao: "integracao do dado externo" recebida por engano é ignorada (null)', () => {
      const indicador = converter({
        ...INDICADOR_META_API_CONFIGURADO_API,
        'integracao do dado externo': INDICADOR_META_DADO_EXTERNO_API['integracao do dado externo'],
      })

      expect(indicador.integracaoDoDadoExterno).toBeNull()
    })

    it('indicador de meta manual: fonteDaMeta, situacaoDaMetaViaApi, tarefaBitrix e integracaoDoDadoExterno ficam undefined', () => {
      const indicador = converter({
        ...INDICADOR_COBERTURA_VISITAS_API,
        'fonte da meta': null,
        'situacao da meta via api': null,
        tarefa: tarefaMetaApi('qualquer'),
      })

      expect(indicador.fonteDaMeta).toBeUndefined()
      expect(indicador.situacaoDaMetaViaApi).toBeUndefined()
      expect(indicador.tarefaBitrix).toBeUndefined()
      expect(indicador.integracaoDoDadoExterno).toBeUndefined()
    })
  })

  describe('paraCorpoNovoIndicador', () => {
    const BASE: NovoIndicador = {
      nome: 'Faturamento com meta do ERP',
      descricao: null,
      origemDaMeta: 'terceiro',
      sentido: 'maior_melhor',
      metaEditavel: false,
      dadoExterno: 1,
    }

    it('fonteDaMeta dado_externo: "fonte da meta" dado_externo, "meta editavel" false, sem meta', () => {
      const corpo = paraCorpoNovoIndicador({ ...BASE, fonteDaMeta: 'dado_externo' })

      expect(corpo).toEqual({
        nome: 'Faturamento com meta do ERP',
        descricao: null,
        'origem da meta': 'terceiro',
        'fonte da meta': 'dado_externo',
        sentido: 'maior_melhor',
        'meta editavel': false,
        'dado externo': 1,
      })
    })

    it('fonteDaMeta integracao com apontamentos: "fonte da meta" integracao, apontamentos e calculo', () => {
      const corpo = paraCorpoNovoIndicador({
        nome: 'Novos clientes com meta da TI',
        descricao: null,
        origemDaMeta: 'terceiro',
        fonteDaMeta: 'integracao',
        sentido: 'maior_melhor',
        metaEditavel: false,
        apontamentos: [6],
        calculo: 'soma',
      })

      expect(corpo).toEqual({
        nome: 'Novos clientes com meta da TI',
        descricao: null,
        'origem da meta': 'terceiro',
        'fonte da meta': 'integracao',
        sentido: 'maior_melhor',
        'meta editavel': false,
        apontamentos: [6],
        calculo: 'soma',
      })
    })

    it('origemDaMeta terceiro sem fonteDaMeta: "fonte da meta" integracao', () => {
      expect(paraCorpoNovoIndicador(BASE)['fonte da meta']).toBe('integracao')
    })

    it('meta manual (sem origemDaMeta): sem "fonte da meta", mesmo que fonteDaMeta seja informada', () => {
      const corpo = paraCorpoNovoIndicador({
        nome: 'Faturamento',
        descricao: null,
        fonteDaMeta: 'dado_externo',
        meta: 10,
        sentido: 'maior_melhor',
        metaEditavel: true,
        dadoExterno: 1,
      })

      expect(corpo).not.toHaveProperty('fonte da meta')
      expect(corpo).toMatchObject({ 'origem da meta': 'manual', meta: 10 })
    })
  })
})

/**
 * F6.11 — Meta via API, executor das integrações (fase 2: `docs/backend/FRONT-meta-via-api-fase2.md` e
 * `docs/backend/API (27).md`, seção "Executor das integrações" — 11/11/2026).
 *
 * `Indicador.integracao` (`IntegracaoDoIndicador`, só com `origem da meta = terceiro`) ganha:
 * - `ultimaConsultaEm: DataApi | null` — de `"ultima consulta em"` (último **sucesso**); ausente/`null` → `null`;
 * - `erroUltimaConsulta: string | null` — de `"erro da ultima consulta"`; ausente/`null` → `null`.
 * Os dois só chegam ao Admin e só na fonte `integracao`. `"tipo de servico"` (`soap`/`rest`) é aceito na
 * listagem, mas não entra no domínio. `filiais sem meta` da fonte `integracao` passa a vir preenchida
 * depois da primeira consulta e é lida como nas demais fontes.
 */
describe('F6.11 — Meta via API, executor: adaptadores (paraIndicador)', () => {
  const converter = (api: IndicadorApiFalso) => paraIndicador(api as IndicadorApi)

  it('fonte integracao já consultada: ultimaConsultaEm com a data do último sucesso e erroUltimaConsulta null', () => {
    const indicador = converter(INDICADOR_META_CONSULTADO_API)

    expect(indicador.integracao).toMatchObject({
      identificador: 'META_TICKET',
      pendente: false,
      ultimaConsultaEm: ULTIMA_CONSULTA_META_EM,
      erroUltimaConsulta: null,
    })
    expect(indicador.situacaoDaMetaViaApi).toBe('ok')
  })

  it('fonte integracao com erro: erroUltimaConsulta com o texto do back-end e a data do último sucesso mantida', () => {
    const indicador = converter(INDICADOR_META_ERRO_CONSULTA_API)

    expect(indicador.integracao).toMatchObject({
      ultimaConsultaEm: ULTIMA_CONSULTA_META_ANTERIOR_EM,
      erroUltimaConsulta: ERRO_ULTIMA_CONSULTA_META,
    })
    expect(indicador.situacaoDaMetaViaApi).toBe('erro')
  })

  it('sem os campos (antes da primeira consulta ou API anterior ao executor): ultimaConsultaEm e erroUltimaConsulta null', () => {
    const indicador = converter(INDICADOR_META_AGUARDANDO_API)

    expect(indicador.integracao?.ultimaConsultaEm).toBeNull()
    expect(indicador.integracao?.erroUltimaConsulta).toBeNull()
  })

  it('campos null explícitos também viram null', () => {
    const indicador = converter({ ...INDICADOR_META_CONSULTADO_API, 'ultima consulta em': null, 'erro da ultima consulta': null })

    expect(indicador.integracao?.ultimaConsultaEm).toBeNull()
    expect(indicador.integracao?.erroUltimaConsulta).toBeNull()
  })

  it('Validador (sem os campos do Admin): integracao com ultimaConsultaEm e erroUltimaConsulta null', () => {
    const indicador = converter(comoValidadorRecebe(INDICADOR_META_ERRO_CONSULTA_API))

    expect(indicador.integracao).toMatchObject({ ultimaConsultaEm: null, erroUltimaConsulta: null })
    expect(indicador.situacaoDaMetaViaApi).toBe('erro')
  })

  it('fonte integracao depois da primeira consulta: filiais sem meta lidas da API', () => {
    expect(converter(INDICADOR_META_CONSULTADO_API).filiaisSemMeta).toEqual(['101', '102'])
    expect(converter(comoValidadorRecebe(INDICADOR_META_CONSULTADO_API)).filiaisSemMeta).toEqual(['101', '102'])
  })

  it('"tipo de servico" não entra no domínio (nem em integracao)', () => {
    const indicador = converter({ ...INDICADOR_META_CONSULTADO_API, 'tipo de servico': 'rest' })

    expect(indicador.integracao).not.toHaveProperty('tipoDeServico')
    expect(indicador.integracao).not.toHaveProperty('tipo de servico')
    expect(indicador).not.toHaveProperty('tipo de servico')
  })

  it('fonte dado_externo continua com integracao sem consulta própria (ultimaConsultaEm e erroUltimaConsulta null)', () => {
    const indicador = converter({ ...INDICADOR_META_DADO_EXTERNO_API })

    expect(indicador.integracao).toMatchObject({ ultimaConsultaEm: null, erroUltimaConsulta: null })
  })

  it('indicador de meta manual continua sem integracao (undefined), mesmo que a API traga os campos do executor', () => {
    const indicador = converter({
      ...INDICADOR_COBERTURA_VISITAS_API,
      'ultima consulta em': ULTIMA_CONSULTA_META_EM,
      'erro da ultima consulta': ERRO_ULTIMA_CONSULTA_META,
      'tipo de servico': 'soap',
    })

    expect(indicador.integracao).toBeUndefined()
  })
})

/**
 * F6.11 — Saída da integração da meta por "chave: tipo" (docs/propostas-backend/FRONT-saida-chave-tipo.md,
 * 11/11/2026, opção B do back-end) no adaptador do indicador (fonte `integracao`, só o Admin):
 * - `"parametros de saida"` vem como objeto `{ chave: tipo }` (formato novo) ou lista (formato antigo) e
 *   entra no domínio como veio (`IntegracaoDoIndicador.parametrosSaida`).
 *
 * Alteração de 11/11/2026 (saída sem mapeamento — `RESPOSTA-FRONT-saida-sem-mapeamento.md`): o
 * `"mapeamento da saida"` que o back-end ainda pode devolver é **ignorado** — `IntegracaoDoIndicador` não tem
 * mais `mapeamentoSaida` — e nenhum valor do campo rejeita o indicador.
 */
describe('F6.11 — Saída "chave: tipo": adaptador do indicador (sem mapeamento da saída)', () => {
  it('formato novo: parametrosSaida é o objeto { chave: tipo }, sem mapeamentoSaida', () => {
    const indicador = paraIndicador(INDICADOR_META_API_CONFIGURADO_API as IndicadorApi)

    expect(indicador.integracao?.parametrosSaida).toEqual(SAIDA_META_VIA_API)
    expect(indicador.integracao).not.toHaveProperty('mapeamentoSaida')
  })

  it('formato novo com o campo de competência na saída: parametrosSaida como veio, sem mapeamentoSaida', () => {
    const indicador = paraIndicador(INDICADOR_META_COM_COMPETENCIA_API as IndicadorApi)

    expect(indicador.integracao?.parametrosSaida).toEqual(SAIDA_META_COM_COMPETENCIA)
    expect(indicador.integracao).not.toHaveProperty('mapeamentoSaida')
  })

  it('formato antigo (saída em lista): parametrosSaida é a lista, sem mapeamentoSaida', () => {
    const indicador = paraIndicador(INDICADOR_META_SAIDA_ANTIGA_API as IndicadorApi)

    expect(indicador.integracao?.parametrosSaida).toEqual(SAIDA_META_VIA_API_ANTIGA)
    expect(indicador.integracao).not.toHaveProperty('mapeamentoSaida')
  })

  it.each<[string, unknown]>([
    ['objeto do formato anterior', { ...MAPEAMENTO_META_VIA_API }],
    ['null', null],
    ['texto', 'codfil'],
    ['"campo da filial" não textual', { ...MAPEAMENTO_META_VIA_API, 'campo da filial': 10 }],
  ])('"mapeamento da saida" %s é ignorado, sem rejeitar o indicador', (_nome, mapeamento) => {
    const indicador = paraIndicador({ ...INDICADOR_META_API_CONFIGURADO_API, 'mapeamento da saida': mapeamento } as IndicadorApi)

    expect(indicador.integracao?.parametrosSaida).toEqual(SAIDA_META_VIA_API)
    expect(indicador.integracao).not.toHaveProperty('mapeamentoSaida')
  })

  it('integração pendente e Validador (sem os campos do Admin): sem mapeamentoSaida', () => {
    expect(paraIndicador(INDICADOR_META_API_PENDENTE_API as IndicadorApi).integracao).not.toHaveProperty('mapeamentoSaida')
    expect(paraIndicador(comoValidadorRecebe(INDICADOR_META_API_CONFIGURADO_API) as IndicadorApi).integracao).not.toHaveProperty(
      'mapeamentoSaida',
    )
  })
})
