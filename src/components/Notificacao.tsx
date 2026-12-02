import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ATRIBUTO_FORA_DO_INERT } from './Dialogo'
import './Notificacao.css'

export type TipoNotificacao = 'sucesso' | 'erro' | 'info'

export interface NotificacaoProps {
  /** Texto exibido. Com `null`, a região fica vazia e nenhum temporizador é agendado. */
  mensagem: string | null
  /** `sucesso` é o padrão. */
  tipo?: TipoNotificacao
  /** Tempo em milissegundos até `onFechar` ser chamado. Padrão: 3000. */
  duracaoMs?: number
  /** Chamado ao fim do prazo para que o chamador limpe a mensagem. */
  onFechar: () => void
}

/**
 * Notificação temporária ("toast") fixa no canto da tela, anunciada por leitores
 * de tela (`role="status"`). O temporizador reinicia sempre que a mensagem muda e é
 * cancelado ao desmontar.
 *
 * A região `role="status"` existe desde a montagem (vazia sem mensagem) e o texto entra nela,
 * para o leitor de tela anunciá-lo (F12.8, M8). Fica num portal próprio no `<body>`, marcado para
 * não receber o `inert` do `Dialogo`: a notificação mostrada com um diálogo aberto continua anunciada.
 */
export function Notificacao({ mensagem, tipo = 'sucesso', duracaoMs = 3000, onFechar }: NotificacaoProps) {
  // Guarda a callback mais recente sem reiniciar o temporizador quando o pai
  // passa uma nova função a cada renderização.
  const onFecharRef = useRef(onFechar)
  useEffect(() => {
    onFecharRef.current = onFechar
  }, [onFechar])

  useEffect(() => {
    if (mensagem === null) return undefined

    const timer = setTimeout(() => {
      onFecharRef.current()
    }, duracaoMs)

    return () => {
      clearTimeout(timer)
    }
  }, [mensagem, duracaoMs])

  const classes = mensagem === null ? 'notificacao-regiao' : `notificacao-regiao notificacao notificacao--${tipo}`
  const atributos = { [ATRIBUTO_FORA_DO_INERT]: '' }

  return createPortal(
    <div role="status" className={classes} {...atributos}>
      {mensagem}
    </div>,
    document.body,
  )
}
