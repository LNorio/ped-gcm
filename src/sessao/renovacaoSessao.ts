/**
 * Renovação silenciosa da sessão (F2.15, D-4).
 *
 * O token vale até o seu "expira em" (12 h). Nas últimas `JANELA_RENOVACAO_MS` (2 h), se o usuário estiver
 * ativo (interação de mouse, teclado ou toque nos últimos `TEMPO_INATIVIDADE_MS`), chama
 * `POST /renovar-token` (`renovarToken`), que troca o token e o "expira em" da sessão sem pedir a senha.
 *
 * - Usuário ativo ao entrar na janela: renova na hora (temporizador no início da janela).
 * - Aba ociosa: renova na primeira interação, desde que o token ainda não tenha expirado.
 * - Uma chamada por vez; a próxima renovação segue o novo "expira em" (`renovado: true`) ou o devolvido
 *   (`renovado: false`).
 * - 401 (limite absoluto de 72 h): avisa `aoAtingirLimite(expiraEm)` uma vez e para de renovar; a sessão
 *   NÃO é encerrada (o token continua valendo até o "expira em").
 * - 403: para de renovar, sem aviso. 429: tenta de novo depois de "segundos para tentar novamente".
 * - Rede e demais falhas: tenta de novo na próxima interação (com um intervalo mínimo entre tentativas).
 * - Sem "expira em": nunca renova.
 *
 * F2.16 (orientações 4 e 5 de `POST /renovar-token`, Swagger de produção 2026-11-30d):
 * - Voltar à aba (`visibilitychange` com a aba visível) conta como interação: dentro da janela, renova na hora.
 * - Uma renovação por vez no módulo: mesmo com duas execuções ativas, nunca há duas chamadas simultâneas.
 * - Sessão entre abas (`sessaoEntreAbas.ts`): ao renovar, publica o token novo; o token renovado por outra aba é
 *   adotado (`definirToken`) e a renovação é reagendada pela nova janela, sem chamar o back-end.
 */

import { ApiError, SEGUNDOS_BLOQUEIO_PADRAO } from '../services/api'
import { renovarToken } from '../services/autenticacao'
import { definirToken, obterExpiraEm, obterToken } from '../services/sessao'
import { ouvirSessaoEntreAbas, publicarTokenRenovado } from './sessaoEntreAbas'

/** Janela antes do "expira em" em que a renovação é feita: 2 horas. */
export const JANELA_RENOVACAO_MS = 2 * 60 * 60 * 1000

/** Sem interação por mais que isso, o usuário é considerado inativo: 30 minutos. */
export const TEMPO_INATIVIDADE_MS = 30 * 60 * 1000

/**
 * Intervalo mínimo antes de tentar de novo depois de uma falha sem tempo informado (rede, 5xx) ou de um
 * `renovado: false` ainda dentro da janela; evita uma chamada a cada movimento do mouse.
 */
const INTERVALO_MINIMO_NOVA_TENTATIVA_MS = 30 * 1000

/**
 * Tempo limite de espera pela resposta de `POST /renovar-token`: 60 segundos. Sem resposta nesse prazo, a renovação
 * é tratada como falha de rede e o indicador "renovação em andamento" é liberado, para que uma requisição que
 * nunca responde não impeça as próximas renovações. A requisição NÃO é cancelada: se o back-end já trocou o token,
 * a resposta tardia ainda é aplicada (`renovarToken` só troca se o token não mudou) e publicada às outras abas.
 */
export const TEMPO_LIMITE_RENOVACAO_MS = 60 * 1000

/** Sinaliza que `POST /renovar-token` não respondeu dentro de `TEMPO_LIMITE_RENOVACAO_MS`. */
const TEMPO_ESGOTADO = Symbol('tempo-esgotado')

/** Eventos que contam como interação do usuário. */
const EVENTOS_ATIVIDADE = ['mousemove', 'mousedown', 'keydown', 'touchstart'] as const

/** Maior atraso aceito por `setTimeout` (~24,8 dias); atrasos maiores disparariam na hora. */
const ATRASO_MAXIMO_MS = 2_147_483_647

/**
 * Renovação em andamento em qualquer execução de `iniciarRenovacaoSessao` (F2.16: uma por vez no módulo; duas
 * chamadas simultâneas fariam a segunda receber 401 "nao autenticado", pois a primeira revoga o token).
 */
let renovacaoEmAndamentoNoModulo = false

export interface OpcoesRenovacaoSessao {
  /** Chamada uma única vez quando a renovação responde 401 (limite de 72 h), com o "expira em" atual. */
  aoAtingirLimite: (expiraEm: string) => void
}

function instanteDe(expiraEm: string | null): number | null {
  if (expiraEm === null) return null
  const instante = Date.parse(expiraEm)
  return Number.isNaN(instante) ? null : instante
}

/**
 * Inicia a renovação silenciosa da sessão atual (token e "expira em" lidos de `sessao.ts`).
 * Devolve a função que para a renovação (remove os ouvintes e o temporizador e ignora respostas pendentes).
 */
export function iniciarRenovacaoSessao({ aoAtingirLimite }: OpcoesRenovacaoSessao): () => void {
  let parado = false
  let encerrado = false
  let emAndamento = false
  let ultimaInteracao = Number.NEGATIVE_INFINITY
  let bloqueadoAte = 0
  let temporizador: ReturnType<typeof setTimeout> | null = null

  function limparTemporizador(): void {
    if (temporizador !== null) clearTimeout(temporizador)
    temporizador = null
  }

  /** Agenda a verificação para o instante informado (se for no futuro). */
  function agendarPara(instante: number): void {
    limparTemporizador()
    const atraso = instante - Date.now()
    if (atraso <= 0) return
    temporizador = setTimeout(verificar, Math.min(atraso, ATRASO_MAXIMO_MS))
  }

  /** Agenda a verificação para o início da janela de renovação ou para o fim do bloqueio. */
  function agendar(): void {
    const expira = instanteDe(obterExpiraEm())
    if (expira === null) {
      limparTemporizador()
      return
    }
    agendarPara(Math.max(expira - JANELA_RENOVACAO_MS, bloqueadoAte))
  }

  function verificar(): void {
    if (parado || encerrado || emAndamento || renovacaoEmAndamentoNoModulo) return
    if (!obterToken()) return
    const expiraEm = obterExpiraEm()
    const expira = instanteDe(expiraEm)
    if (expiraEm === null || expira === null) return

    const agora = Date.now()
    if (agora >= expira) return
    if (agora < expira - JANELA_RENOVACAO_MS) {
      // Ainda fora da janela (ex.: temporizador de longo prazo disparou antes): agenda de novo.
      agendar()
      return
    }
    if (agora < bloqueadoAte) return
    if (agora - ultimaInteracao > TEMPO_INATIVIDADE_MS) return

    void renovar(expiraEm)
  }

  async function renovar(expiraEmUsado: string): Promise<void> {
    emAndamento = true
    renovacaoEmAndamentoNoModulo = true
    limparTemporizador()
    let limite: ReturnType<typeof setTimeout> | null = null
    try {
      const chamada = renovarToken().then((resultado) => {
        // O token desta aba já foi trocado (mesmo que a renovação tenha sido parada ou o tempo limite tenha
        // passado): avisa as outras abas.
        const tokenNovo = obterToken()
        if (resultado.renovado && tokenNovo !== null) publicarTokenRenovado(tokenNovo, obterExpiraEm())
        return resultado
      })
      const tempoEsgotado = new Promise<typeof TEMPO_ESGOTADO>((resolver) => {
        limite = setTimeout(() => resolver(TEMPO_ESGOTADO), TEMPO_LIMITE_RENOVACAO_MS)
      })
      // A falha tardia de uma chamada abandonada pelo tempo limite não pode virar rejeição não tratada.
      chamada.catch(() => {})
      const resultado = await Promise.race([chamada, tempoEsgotado])
      if (parado) return
      if (resultado === TEMPO_ESGOTADO) {
        // Sem resposta: trata como falha de rede (tenta de novo na próxima interação).
        bloqueadoAte = Date.now() + INTERVALO_MINIMO_NOVA_TENTATIVA_MS
        return
      }
      if (!resultado.renovado) bloqueadoAte = Date.now() + INTERVALO_MINIMO_NOVA_TENTATIVA_MS
      agendar()
    } catch (erro) {
      if (parado) return
      const status = erro instanceof ApiError ? erro.status : -1
      if (status === 401) {
        encerrado = true
        aoAtingirLimite(obterExpiraEm() ?? expiraEmUsado)
        return
      }
      if (status === 403) {
        encerrado = true
        return
      }
      if (status === 429) {
        const segundos =
          erro instanceof ApiError && erro.tentarNovamenteEm !== undefined ? erro.tentarNovamenteEm : SEGUNDOS_BLOQUEIO_PADRAO
        bloqueadoAte = Date.now() + segundos * 1000
        agendar()
        return
      }
      // Rede e demais falhas: tenta de novo na próxima interação.
      bloqueadoAte = Date.now() + INTERVALO_MINIMO_NOVA_TENTATIVA_MS
    } finally {
      if (limite !== null) clearTimeout(limite)
      emAndamento = false
      renovacaoEmAndamentoNoModulo = false
    }
  }

  function aoInteragir(): void {
    ultimaInteracao = Date.now()
    verificar()
  }

  /** F2.16: voltar à aba conta como interação (ocultar a aba não faz nada). */
  function aoMudarVisibilidade(): void {
    if (document.visibilityState === 'visible') aoInteragir()
  }

  const opcoesOuvinte: AddEventListenerOptions = { capture: true, passive: true }
  for (const evento of EVENTOS_ATIVIDADE) window.addEventListener(evento, aoInteragir, opcoesOuvinte)
  document.addEventListener('visibilitychange', aoMudarVisibilidade)

  // F2.16: token renovado por outra aba → adota o token e reagenda pela nova janela, sem chamar o back-end.
  const pararDeOuvir = ouvirSessaoEntreAbas((mensagem) => {
    if (parado || mensagem.tipo !== 'token-renovado') return
    definirToken(mensagem.token, mensagem.expiraEm)
    agendar()
  })
  agendar()

  return () => {
    parado = true
    limparTemporizador()
    for (const evento of EVENTOS_ATIVIDADE) window.removeEventListener(evento, aoInteragir, opcoesOuvinte)
    document.removeEventListener('visibilitychange', aoMudarVisibilidade)
    pararDeOuvir()
  }
}

function doisDigitos(valor: number): string {
  return String(valor).padStart(2, '0')
}

/**
 * Aviso de fim da sessão (limite de 72 h), com o horário local HH:MM (24 h) do "expira em":
 * "Sua sessão termina às HH:MM. Salve o que estiver fazendo e entre novamente antes desse horário."
 */
export function textoFimDaSessao(expiraEm: string): string {
  const data = new Date(expiraEm)
  if (Number.isNaN(data.getTime())) {
    return 'Sua sessão termina em breve. Salve o que estiver fazendo e entre novamente.'
  }
  const horario = `${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}`
  return `Sua sessão termina às ${horario}. Salve o que estiver fazendo e entre novamente antes desse horário.`
}
