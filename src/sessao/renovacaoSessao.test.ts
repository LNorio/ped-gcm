import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EVENTO_SESSAO_EXPIRADA } from '../services/api'
import { definirToken, limparToken, obterExpiraEm, obterToken } from '../services/sessao'
import {
  cabecalhoDaChamada,
  respostaErro,
  respostaJson,
  respostaPendente,
  rotaEmSequencia,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../test/apiFalsa'
import { JANELA_RENOVACAO_MS, TEMPO_INATIVIDADE_MS, iniciarRenovacaoSessao, textoFimDaSessao } from './renovacaoSessao'

/**
 * F2.15 — agendamento da renovação silenciosa (`iniciarRenovacaoSessao`), com timers falsos.
 *
 * Regras:
 * - renova (`POST /api/renovar-token`) quando faltarem 2 h ou menos para o "expira em" e o usuário estiver
 *   ativo (interação de mouse, teclado ou toque nos últimos 30 minutos); uma única chamada por vez;
 * - aba ociosa ao entrar na janela: renova na primeira interação, desde que o token ainda não tenha expirado;
 * - `renovado: true`: o token e o "expira em" são trocados e a próxima renovação segue o novo "expira em";
 *   `renovado: false`: reagenda pelo "expira em" devolvido;
 * - 401 (limite absoluto de 72 h): avisa `aoAtingirLimite(expiraEm)` uma vez, para de renovar e NÃO encerra a
 *   sessão (o token continua valendo até o "expira em");
 * - 403: para de renovar, sem aviso; 429: tenta de novo depois de "segundos para tentar novamente";
 *   erro de rede: tenta de novo na próxima interação;
 * - sem "expira em" (nulo ou ausente): nunca renova.
 */
const MINUTO = 60 * 1000
const HORA = 60 * MINUTO

/** Início de todos os testes, no horário local (independe do fuso da máquina). */
const AGORA = new Date(2026, 10, 26, 8, 0, 0)

/** "expira em" no formato da API (date-time com fuso) a `ms` de AGORA. */
function expiraEmDaqui(ms: number): string {
  return new Date(AGORA.getTime() + ms).toISOString()
}

const EXPIRA_INICIAL = expiraEmDaqui(3 * HORA)

function renovadoApi(token: string, expiraEm: string) {
  return { renovado: true, nome: 'Fulano de Tal', role: 'gerente', token, 'expira em': expiraEm, mensagem: 'token renovado' }
}

function renovacoes(chamadas: ChamadaRegistrada[]): ChamadaRegistrada[] {
  return chamadas.filter((chamada) => chamada.metodo === 'POST' && chamada.caminho === '/api/renovar-token')
}

async function avancar(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

/** Deixa as respostas simuladas da API (promessas) serem processadas. */
async function processarRespostas(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
  await vi.advanceTimersByTimeAsync(0)
}

const interacoes = {
  teclado: () => fireEvent.keyDown(document.body, { key: 'a' }),
  'movimento do mouse': () => fireEvent.mouseMove(document.body),
  'clique do mouse': () => fireEvent.mouseDown(document.body),
  toque: () => fireEvent.touchStart(document.body),
} as const

async function interagir(): Promise<void> {
  interacoes.teclado()
  await processarRespostas()
}

describe('F2.15 — Renovação silenciosa da sessão (agendamento)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>
  let parar: (() => void) | null = null
  const aoAtingirLimite = vi.fn<(expiraEm: string) => void>()
  const ouvinteExpirada = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers({ now: AGORA })
    sessionStorage.clear()
    limparToken()
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    aoAtingirLimite.mockReset()
    ouvinteExpirada.mockReset()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, ouvinteExpirada)
  })

  afterEach(() => {
    parar?.()
    parar = null
    window.removeEventListener(EVENTO_SESSAO_EXPIRADA, ouvinteExpirada)
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function iniciar(rotaRenovar: RotaFalsa, expiraEm: string | null = EXPIRA_INICIAL): ChamadaRegistrada[] {
    definirToken('1|inicial', expiraEm)
    const chamadas = simularApi(fetchFalso, { 'POST /api/renovar-token': rotaRenovar })
    parar = iniciarRenovacaoSessao({ aoAtingirLimite })
    return chamadas
  }

  it('constantes: janela de 2 horas e inatividade de 30 minutos', () => {
    expect(JANELA_RENOVACAO_MS).toBe(2 * HORA)
    expect(TEMPO_INATIVIDADE_MS).toBe(30 * MINUTO)
  })

  describe('usuário ativo ao entrar na janela', () => {
    it('renova quando faltam 2 h para o "expira em", com POST /api/renovar-token e o token atual', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))
      await avancar(50 * MINUTO)
      await interagir()

      await avancar(9 * MINUTO + 59 * 1000)
      expect(renovacoes(chamadas)).toHaveLength(0)

      await avancar(1000)
      await processarRespostas()

      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(renovacoes(chamadas)[0].init?.body ?? undefined).toBeUndefined()
      expect(cabecalhoDaChamada(renovacoes(chamadas)[0], 'Authorization')).toBe('Bearer 1|inicial')
    })

    it('fora da janela, interações não chamam a renovação', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))

      for (let i = 0; i < 5; i += 1) {
        await interagir()
        await avancar(10 * MINUTO)
      }

      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('"expira em" com fuso diferente do local é interpretado corretamente', async () => {
      const chamadas = iniciar(
        () => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))),
        // Mesmo instante de EXPIRA_INICIAL (AGORA + 3 h), escrito com o fuso -04:00.
        (() => {
          const instante = new Date(AGORA.getTime() + 3 * HORA - 4 * HORA)
          const iso = instante.toISOString().replace(/\.\d{3}Z$/, '')
          return `${iso}-04:00`
        })(),
      )
      await avancar(55 * MINUTO)
      await interagir()

      await avancar(4 * MINUTO)
      expect(renovacoes(chamadas)).toHaveLength(0)
      await avancar(1 * MINUTO)
      await processarRespostas()

      expect(renovacoes(chamadas)).toHaveLength(1)
    })

    it('já dentro da janela ao iniciar: renova na interação', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))), expiraEmDaqui(1 * HORA))

      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(1)
    })

    it.each(Object.keys(interacoes) as Array<keyof typeof interacoes>)(
      'conta como interação: %s',
      async (tipo) => {
        const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))), expiraEmDaqui(1 * HORA))

        interacoes[tipo]()
        await processarRespostas()

        expect(renovacoes(chamadas)).toHaveLength(1)
      },
    )
  })

  describe('aba ociosa ao entrar na janela', () => {
    it('sem interação nos últimos 30 minutos não renova ao entrar na janela; renova na primeira interação', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))
      await avancar(20 * MINUTO)
      await interagir()

      await avancar(50 * MINUTO)
      await processarRespostas()
      expect(renovacoes(chamadas)).toHaveLength(0)

      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(1)
    })

    it('sem nenhuma interação: não renova enquanto o tempo passa', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))

      await avancar(2 * HORA + 59 * MINUTO)
      await processarRespostas()

      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('com o token já expirado, a interação não chama a renovação', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))

      await avancar(3 * HORA + 1 * MINUTO)
      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('"expira em" já passado ao iniciar: não renova', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))), expiraEmDaqui(-1 * MINUTO))

      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(0)
    })
  })

  describe('uma chamada por vez', () => {
    it('com a renovação em andamento, novas interações não fazem outra chamada', async () => {
      const pendente = respostaPendente()
      const chamadas = iniciar(pendente.rota, expiraEmDaqui(1 * HORA))

      await interagir()
      await interagir()
      interacoes['movimento do mouse']()
      interacoes.toque()
      await avancar(5 * MINUTO)

      expect(renovacoes(chamadas)).toHaveLength(1)

      pendente.responder(respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))
      await processarRespostas()
      expect(obterToken()).toBe('2|novo')
    })
  })

  describe('renovado: true', () => {
    it('troca o token e o "expira em" na sessão', async () => {
      const novoExpira = expiraEmDaqui(13 * HORA)
      iniciar(() => respostaJson(renovadoApi('2|novo', novoExpira)), expiraEmDaqui(1 * HORA))

      await interagir()

      expect(obterToken()).toBe('2|novo')
      expect(obterExpiraEm()).toBe(novoExpira)
      expect(sessionStorage.getItem('ped.token')).toBe('2|novo')
    })

    it('a próxima renovação segue o novo "expira em", com o token novo', async () => {
      const chamadas = iniciar(
        rotaEmSequencia(
          () => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))),
          () => respostaJson(renovadoApi('3|outro', expiraEmDaqui(25 * HORA))),
        ),
        expiraEmDaqui(1 * HORA),
      )
      await interagir()
      expect(renovacoes(chamadas)).toHaveLength(1)

      // Fora da nova janela (que começa em AGORA + 11 h): interações não renovam.
      await avancar(5 * MINUTO)
      await interagir()
      await avancar(10 * HORA + 40 * MINUTO)
      await interagir()
      expect(renovacoes(chamadas)).toHaveLength(1)

      await avancar(20 * MINUTO)
      await processarRespostas()

      expect(renovacoes(chamadas)).toHaveLength(2)
      expect(cabecalhoDaChamada(renovacoes(chamadas)[1], 'Authorization')).toBe('Bearer 2|novo')
      expect(obterToken()).toBe('3|outro')
    })

    it('não dispara "sessao-expirada" nem chama aoAtingirLimite', async () => {
      iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))), expiraEmDaqui(1 * HORA))

      await interagir()

      expect(ouvinteExpirada).not.toHaveBeenCalled()
      expect(aoAtingirLimite).not.toHaveBeenCalled()
    })
  })

  describe('renovado: false', () => {
    it('mantém o token e reagenda pelo "expira em" devolvido', async () => {
      const devolvido = expiraEmDaqui(5 * HORA)
      const chamadas = iniciar(
        rotaEmSequencia(
          () => respostaJson({ renovado: false, 'expira em': devolvido, mensagem: 'token ainda nao precisa ser renovado' }),
          () => respostaJson(renovadoApi('2|novo', expiraEmDaqui(15 * HORA))),
        ),
      )
      await avancar(50 * MINUTO)
      await interagir()
      await avancar(10 * MINUTO)
      await processarRespostas()
      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(obterToken()).toBe('1|inicial')
      expect(obterExpiraEm()).toBe(devolvido)

      // Nova janela: AGORA + 3 h. Antes dela, interações não renovam.
      await avancar(5 * MINUTO)
      await interagir()
      await avancar(1 * HORA + 45 * MINUTO)
      await interagir()
      expect(renovacoes(chamadas)).toHaveLength(1)

      await avancar(10 * MINUTO)
      await processarRespostas()

      expect(renovacoes(chamadas)).toHaveLength(2)
      expect(obterToken()).toBe('2|novo')
    })
  })

  describe('401: limite absoluto de 72 horas', () => {
    function rota401(): RotaFalsa {
      return () => respostaErro(401, 'sessao expirada; entre novamente')
    }

    it('chama aoAtingirLimite com o "expira em" atual, uma única vez', async () => {
      const expiraEm = expiraEmDaqui(1 * HORA)
      iniciar(rota401(), expiraEm)

      await interagir()

      expect(aoAtingirLimite).toHaveBeenCalledTimes(1)
      expect(aoAtingirLimite).toHaveBeenCalledWith(expiraEm)
    })

    it('não encerra a sessão: mantém o token e o "expira em" e não dispara "sessao-expirada"', async () => {
      const expiraEm = expiraEmDaqui(1 * HORA)
      iniciar(rota401(), expiraEm)

      await interagir()

      expect(obterToken()).toBe('1|inicial')
      expect(obterExpiraEm()).toBe(expiraEm)
      expect(ouvinteExpirada).not.toHaveBeenCalled()
    })

    it('para de tentar renovar', async () => {
      const chamadas = iniciar(rota401(), expiraEmDaqui(1 * HORA))
      await interagir()

      for (let i = 0; i < 4; i += 1) {
        await avancar(10 * MINUTO)
        await interagir()
      }

      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(aoAtingirLimite).toHaveBeenCalledTimes(1)
    })
  })

  describe('403', () => {
    it('para de renovar, sem aviso, sem encerrar a sessão', async () => {
      const chamadas = iniciar(() => respostaErro(403, 'colaborador desligado da empresa - acesso bloqueado'), expiraEmDaqui(1 * HORA))
      await interagir()

      for (let i = 0; i < 4; i += 1) {
        await avancar(10 * MINUTO)
        await interagir()
      }

      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(aoAtingirLimite).not.toHaveBeenCalled()
      expect(ouvinteExpirada).not.toHaveBeenCalled()
      expect(obterToken()).toBe('1|inicial')
    })
  })

  describe('429', () => {
    it('tenta de novo só depois de "segundos para tentar novamente"', async () => {
      const chamadas = iniciar(
        rotaEmSequencia(
          () => respostaJson({ mensagem: 'muitas tentativas', 'segundos para tentar novamente': 30 }, 429),
          () => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))),
        ),
        expiraEmDaqui(1 * HORA),
      )
      await interagir()
      expect(renovacoes(chamadas)).toHaveLength(1)

      await interagir()
      await avancar(29 * 1000)
      await interagir()
      expect(renovacoes(chamadas)).toHaveLength(1)

      await avancar(1000)
      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(2)
      expect(obterToken()).toBe('2|novo')
      expect(aoAtingirLimite).not.toHaveBeenCalled()
    })
  })

  describe('erro de rede', () => {
    it('tenta de novo na próxima interação (e não sozinho pelo tempo)', async () => {
      let tentativas = 0
      const chamadas = iniciar(() => {
        tentativas += 1
        if (tentativas === 1) throw new TypeError('Failed to fetch')
        return respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA)))
      })
      await avancar(50 * MINUTO)
      await interagir()
      await avancar(10 * MINUTO)
      await processarRespostas()
      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(obterToken()).toBe('1|inicial')

      await avancar(10 * MINUTO)
      await processarRespostas()
      expect(renovacoes(chamadas)).toHaveLength(1)

      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(2)
      expect(obterToken()).toBe('2|novo')
      expect(aoAtingirLimite).not.toHaveBeenCalled()
    })
  })

  describe('sem "expira em"', () => {
    it('com "expira em" nulo nunca renova', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))), null)

      for (let i = 0; i < 6; i += 1) {
        await interagir()
        await avancar(2 * HORA)
      }

      expect(renovacoes(chamadas)).toHaveLength(0)
    })
  })

  describe('parar()', () => {
    it('depois de parar, nem o tempo nem as interações renovam', async () => {
      const chamadas = iniciar(() => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))))
      await avancar(50 * MINUTO)
      await interagir()

      parar?.()
      parar = null
      await avancar(20 * MINUTO)
      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(0)
    })

    it('resposta 401 que chega depois de parar não chama aoAtingirLimite', async () => {
      const pendente = respostaPendente()
      iniciar(pendente.rota, expiraEmDaqui(1 * HORA))
      await interagir()

      parar?.()
      parar = null
      pendente.responder(respostaErro(401, 'sessao expirada; entre novamente'))
      await processarRespostas()

      expect(aoAtingirLimite).not.toHaveBeenCalled()
    })
  })

  describe('restauração (recarga da página)', () => {
    it('usa o "expira em" restaurado do sessionStorage', async () => {
      limparToken()
      sessionStorage.setItem('ped.token', '1|salvo')
      sessionStorage.setItem('ped.expiraEm', expiraEmDaqui(1 * HORA))
      const chamadas = simularApi(fetchFalso, {
        'POST /api/renovar-token': () => respostaJson(renovadoApi('2|novo', expiraEmDaqui(13 * HORA))),
      })
      parar = iniciarRenovacaoSessao({ aoAtingirLimite })

      await interagir()

      expect(renovacoes(chamadas)).toHaveLength(1)
      expect(cabecalhoDaChamada(renovacoes(chamadas)[0], 'Authorization')).toBe('Bearer 1|salvo')
    })
  })
})

describe('F2.15 — textoFimDaSessao', () => {
  it('monta o aviso com o horário local HH:MM do "expira em"', () => {
    const expiraEm = new Date(2026, 10, 26, 9, 5, 0).toISOString()

    expect(textoFimDaSessao(expiraEm)).toBe(
      'Sua sessão termina às 09:05. Salve o que estiver fazendo e entre novamente antes desse horário.',
    )
  })

  it('usa 24 horas (ex.: 20:45)', () => {
    const expiraEm = new Date(2026, 10, 26, 20, 45, 0).toISOString()

    expect(textoFimDaSessao(expiraEm)).toBe(
      'Sua sessão termina às 20:45. Salve o que estiver fazendo e entre novamente antes desse horário.',
    )
  })
})
