/**
 * Sessão compartilhada entre abas (F2.16, D-4; decisão de 30/11/2026).
 *
 * O token continua em `sessionStorage` (RF-04: nunca `localStorage`), que é separado por aba e não dispara o
 * evento `storage` nas outras. Por isso as abas trocam a sessão pelo `BroadcastChannel` "ped-sessao":
 * - `token-renovado`: a aba que renovou publica o token e o "expira em" novos, e as outras os adotam (o token
 *   antigo foi revogado no back-end);
 * - `logout`: a aba que saiu avisa as outras com o token da sessão encerrada; só as abas que usam esse mesmo
 *   token voltam ao login (alterado em 01/12/2026).
 *
 * Todas as escutas do módulo compartilham uma única instância do canal, e a publicação usa essa mesma
 * instância quando há escuta ativa: o navegador nunca entrega a mensagem à instância que a enviou, então o
 * que a própria aba publica não volta para os seus ouvintes. Sem `BroadcastChannel` no ambiente, publicar e
 * ouvir são no-op.
 */

/** Nome do canal usado pelas abas do PED. */
export const CANAL_SESSAO = 'ped-sessao'

export type MensagemSessao = { tipo: 'token-renovado'; token: string; expiraEm: string | null } | { tipo: 'logout'; token: string }

type Ouvinte = (mensagem: MensagemSessao) => void

let canalCompartilhado: BroadcastChannel | null = null
const ouvintes = new Set<Ouvinte>()

function broadcastDisponivel(): boolean {
  return typeof globalThis.BroadcastChannel === 'function'
}

/** Valida o formato da mensagem recebida; devolve `null` para mensagens fora do formato. */
function lerMensagem(dados: unknown): MensagemSessao | null {
  if (typeof dados !== 'object' || dados === null) return null
  const registro = dados as Record<string, unknown>
  if (registro.tipo !== 'logout' && registro.tipo !== 'token-renovado') return null
  const { token, expiraEm } = registro
  if (typeof token !== 'string' || token === '') return null
  // Logout identifica a sessão encerrada pelo token (01/12/2026); só as abas com esse token saem.
  if (registro.tipo === 'logout') return { tipo: 'logout', token }
  if (expiraEm !== undefined && expiraEm !== null && typeof expiraEm !== 'string') return null
  return { tipo: 'token-renovado', token, expiraEm: expiraEm ?? null }
}

function aoReceber(evento: MessageEvent): void {
  const mensagem = lerMensagem(evento.data)
  if (mensagem === null) return
  for (const ouvinte of [...ouvintes]) {
    try {
      ouvinte(mensagem)
    } catch {
      // Falha de um ouvinte não impede os demais.
    }
  }
}

function publicar(mensagem: MensagemSessao): void {
  if (!broadcastDisponivel()) return
  try {
    if (canalCompartilhado !== null) {
      canalCompartilhado.postMessage(mensagem)
      return
    }
    // Sem escuta ativa: canal temporário (a mensagem já postada é entregue mesmo após o fechamento).
    const canal = new BroadcastChannel(CANAL_SESSAO)
    canal.postMessage(mensagem)
    canal.close()
  } catch {
    // Canal indisponível ou fechado: as outras abas seguem com a regra de cada uma (F2.15).
  }
}

/** Publica às outras abas o token renovado e o seu "expira em". */
export function publicarTokenRenovado(token: string, expiraEm: string | null): void {
  publicar({ tipo: 'token-renovado', token, expiraEm })
}

/** Publica às outras abas que a sessão do `token` foi encerrada. */
export function publicarLogout(token: string): void {
  publicar({ tipo: 'logout', token })
}

/**
 * Chama `ouvinte` para cada mensagem válida publicada por outra aba. Devolve a função que para de ouvir (a
 * última escuta a parar fecha o canal).
 */
export function ouvirSessaoEntreAbas(ouvinte: Ouvinte): () => void {
  if (!broadcastDisponivel()) return () => {}
  try {
    if (canalCompartilhado === null) {
      canalCompartilhado = new BroadcastChannel(CANAL_SESSAO)
      canalCompartilhado.addEventListener('message', aoReceber)
    }
  } catch {
    canalCompartilhado = null
    return () => {}
  }
  // Função própria por escuta, para que o mesmo ouvinte registrado duas vezes seja removido uma de cada vez.
  const registro: Ouvinte = (mensagem) => ouvinte(mensagem)
  ouvintes.add(registro)
  let ativo = true

  return () => {
    if (!ativo) return
    ativo = false
    ouvintes.delete(registro)
    if (ouvintes.size > 0 || canalCompartilhado === null) return
    const canal = canalCompartilhado
    canalCompartilhado = null
    canal.removeEventListener('message', aoReceber)
    try {
      canal.close()
    } catch {
      // Já fechado.
    }
  }
}
