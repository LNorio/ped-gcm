/**
 * F11.1 — Tela Início (integração: app completo com a rede simulada; RF-01, RF-06 a RF-11).
 *
 * A página Início (`src/pages/inicio/InicioPage.tsx`, rota `/`) mantém sempre o título `<h1>` "Início" e
 * consulta `GET /api/ped/inicio` (via `useInicio`/`obterInicio`) com a filial do cabeçalho: "Todas as
 * filiais" → sem `filial`; uma filial → `?filial={código}`. Trocar a filial consulta de novo. Durante a
 * carga, "Carregando o Início…" é anunciado (região de status); em erro, a mensagem aparece em
 * `role="alert"` com o botão "Tentar novamente", que consulta de novo.
 *
 * A rota é carregada sob demanda: os testes esperam a tela com `findBy*`/`waitFor` (timeout padrão do
 * projeto, `src/test/setup.ts`), sem depender de tempos curtos.
 *
 * `?filial=` para todos os perfis, dentro do escopo — D6 da resposta do back-end de 25/11/2026
 * (`docs/backend/FRONT-resposta-verificacao-swagger-2026-11-25.md`): todos os perfis podem pedir uma filial
 * dentro do próprio escopo (Admin e Validador: todas; os demais: a própria mais a abrangência). O front não
 * restringe o envio por perfil: a filial do cabeçalho vai em `?filial={código}`; "Todas as filiais" (ou
 * nenhuma filial) não envia o parâmetro. Os dois `403` do escopo aparecem como a mensagem da API em
 * `role="alert"`, com "Tentar novamente" ("voce nao tem acesso a esta filial" e "usuario sem filial definida").
 */
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../../services/sessao'
import {
  FILIAIS_API,
  acessoApi,
  cabecalhoDaChamada,
  respostaErro,
  respostaJson,
  simularApi,
  type ChamadaRegistrada,
} from '../../test/apiFalsa'
import {
  MENSAGEM_FILIAL_FORA_DO_ESCOPO,
  MENSAGEM_FILIAL_INEXISTENTE,
  MENSAGEM_SEM_FILIAL_DEFINIDA,
  adiado,
  inicioAdminApi,
  inicioPreenchedorApi,
  inicioValidadorApi,
  rotasDoInicio,
} from '../../test/inicioFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import { usuarioRapido } from '../../test/usuario'

const ROTA = '/api/ped/inicio'
const CARREGANDO = 'Carregando o Início…'
const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'

describe('F11.1 — Tela Início (integração: GET /api/ped/inicio pela filial do cabeçalho)', () => {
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

  const getsInicio = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === ROTA)
  const seletorFilial = () => within(screen.getByRole('banner')).getByRole('combobox', { name: 'Filial' })
  const parametros = (chamada: ChamadaRegistrada) => [...chamada.url.searchParams.entries()]

  async function abrirInicio() {
    renderizarApp('/')
    return await screen.findByRole('heading', { level: 1, name: 'Início' })
  }

  /** Preenchedor com abrangência: a própria filial (101) e a 102. */
  const acessoPreenchedorComAbrangencia = () =>
    acessoApi({ perfil: 'preenchedor', 'todas as filiais': false, filiais: [FILIAIS_API[1], FILIAIS_API[2]] })

  describe('filial do cabeçalho por perfil', () => {
    it('Admin: um GET sem filial com o Bearer; a 101 consulta ?filial=101, "Todas" volta sem filial e a 102 recusada (404) mostra a mensagem e "Tentar novamente"', async () => {
      const user = usuarioRapido()
      const chamadas = simularApi(fetchFalso, rotasDoInicio('admin'))

      await abrirInicio()

      await waitFor(() => expect(getsInicio(chamadas)).toHaveLength(1))
      await waitFor(() => expect(screen.queryByText(CARREGANDO)).not.toBeInTheDocument())
      expect(getsInicio(chamadas)).toHaveLength(1)
      expect(getsInicio(chamadas)[0].url.search).toBe('')
      expect(cabecalhoDaChamada(getsInicio(chamadas)[0], 'Authorization')).toBe('Bearer token-salvo')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()

      await user.selectOptions(seletorFilial(), '101')
      await waitFor(() => expect(getsInicio(chamadas)).toHaveLength(2))
      expect(parametros(getsInicio(chamadas)[1])).toEqual([['filial', '101']])

      await user.selectOptions(seletorFilial(), 'todas')
      await waitFor(() => expect(getsInicio(chamadas)).toHaveLength(3))
      expect(getsInicio(chamadas)[2].url.search).toBe('')

      await user.selectOptions(seletorFilial(), '102')
      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAGEM_FILIAL_INEXISTENTE)
      expect(getsInicio(chamadas).at(-1)!.url.searchParams.get('filial')).toBe('102')
      expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    })

    it('Validador com "Todas as filiais" (A-03): GET sem filial; a filial escolhida vai em ?filial= e a API responde pelo escopo', async () => {
      const user = usuarioRapido()
      const chamadas = simularApi(fetchFalso, { ...rotasDoInicio('validador'), [`GET ${ROTA}`]: () => respostaJson(inicioValidadorApi()) })
      await abrirInicio()
      await waitFor(() => expect(getsInicio(chamadas)).toHaveLength(1))
      expect(getsInicio(chamadas)[0].url.search).toBe('')

      await user.selectOptions(seletorFilial(), '101')
      await waitFor(() => expect(getsInicio(chamadas)).toHaveLength(2))
      expect(parametros(getsInicio(chamadas)[1])).toEqual([['filial', '101']])

      await user.selectOptions(seletorFilial(), '102')
      await waitFor(() => expect(getsInicio(chamadas)).toHaveLength(3))
      expect(getsInicio(chamadas)[2].url.searchParams.get('filial')).toBe('102')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('Preenchedor com abrangência: começa com a própria filial (?filial=101); a 102 vai em ?filial=102 e o 403 fora do escopo mostra a mensagem e "Tentar novamente"', async () => {
      const user = usuarioRapido()
      const chamadas = simularApi(fetchFalso, {
        ...rotasDoInicio('preenchedor'),
        'GET /api/ped/acesso': () => respostaJson(acessoPreenchedorComAbrangencia()),
        [`GET ${ROTA}`]: (_init, url) =>
          url.searchParams.get('filial') === '102'
            ? respostaErro(403, MENSAGEM_FILIAL_FORA_DO_ESCOPO)
            : respostaJson(inicioPreenchedorApi()),
      })
      await abrirInicio()
      await waitFor(() => expect(getsInicio(chamadas)).toHaveLength(1))
      expect(parametros(getsInicio(chamadas)[0])).toEqual([['filial', '101']])

      await user.selectOptions(seletorFilial(), '102')

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAGEM_FILIAL_FORA_DO_ESCOPO)
      expect(parametros(getsInicio(chamadas).at(-1)!)).toEqual([['filial', '102']])
      expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    })

    it('sem filial e sem abrangência (403 "usuario sem filial definida"): consulta sem ?filial e mostra a mensagem da API', async () => {
      const chamadas = simularApi(fetchFalso, {
        ...rotasDoInicio('preenchedor'),
        'GET /api/ped/acesso': () => respostaJson(acessoApi({ perfil: 'preenchedor', 'todas as filiais': false, filiais: [] })),
        [`GET ${ROTA}`]: () => respostaErro(403, MENSAGEM_SEM_FILIAL_DEFINIDA),
      })

      await abrirInicio()

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAGEM_SEM_FILIAL_DEFINIDA)
      expect(getsInicio(chamadas)[0].url.search).toBe('')
      expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
    })
  })

  describe('carregamento e erros', () => {
    it('enquanto a API não responde, anuncia "Carregando o Início…"; ao responder, o anúncio some', async () => {
      const resposta = adiado<Response>()
      simularApi(fetchFalso, rotasDoInicio('admin', { [`GET ${ROTA}`]: () => resposta.promessa }))

      await abrirInicio()

      expect(await screen.findByText(CARREGANDO)).toBeInTheDocument()

      resposta.resolver(respostaJson(inicioAdminApi()))

      await waitFor(() => expect(screen.queryByText(CARREGANDO)).not.toBeInTheDocument())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('erro da API (500): mensagem em role="alert"; "Tentar novamente" consulta de novo e, no sucesso, o alerta some', async () => {
      const user = usuarioRapido()
      let tentativas = 0
      const chamadas = simularApi(
        fetchFalso,
        rotasDoInicio('admin', {
          [`GET ${ROTA}`]: () => {
            tentativas += 1
            return tentativas === 1 ? respostaErro(500, 'Falha ao montar o inicio.') : respostaJson(inicioAdminApi())
          },
        }),
      )
      await abrirInicio()

      expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao montar o inicio.')

      await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

      await waitFor(() => expect(getsInicio(chamadas)).toHaveLength(2))
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
      expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument()
    })

    it('sem perfil no PED (403): mostra a mensagem da API', async () => {
      simularApi(fetchFalso, rotasDoInicio('validador', { [`GET ${ROTA}`]: () => respostaErro(403, 'Usuario sem acesso ao PED.') }))

      await abrirInicio()

      expect(await screen.findByRole('alert')).toHaveTextContent('Usuario sem acesso ao PED.')
    })

    it('sessão expirada (401): volta ao login com o aviso de sessão expirada', async () => {
      simularApi(fetchFalso, rotasDoInicio('admin', { [`GET ${ROTA}`]: () => respostaErro(401) }))

      await abrirInicio()

      expect(await screen.findByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
      expect(obterToken()).toBeNull()
    })
  })
})
