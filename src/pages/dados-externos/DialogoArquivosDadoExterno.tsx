/**
 * Arquivos anexos de um dado externo (F5.23): consulta e download.
 *
 * Com `dado` nulo, nada é renderizado. Senão, o diálogo "Arquivos de {nome}" lista cada anexo com o nome
 * e o tamanho (pt-BR) e um botão "Baixar {nome}". O download usa `baixarAnexoDadoExterno` (com o nome do
 * anexo como reserva, quando a resposta não traz `Content-Disposition`) e `baixarArquivo`; na falha, a
 * mensagem do erro aparece no diálogo (`role="alert"`), que continua aberto. Os anexos não são editáveis
 * depois de salvo (RF-29).
 *
 * Durante um download, os botões "Baixar" ficam com `aria-disabled` (não `disabled`, para o botão com foco
 * não perdê-lo) e os cliques são ignorados; o botão do download em andamento mostra "Baixando…".
 */
import { useId, useRef, useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Botao } from '../../components/Botao'
import { Dialogo } from '../../components/Dialogo'
import { mensagemDeErro } from '../../services/api'
import { baixarAnexoDadoExterno } from '../../services/dadosExternosService'
import type { AnexoDadoExterno, DadoExterno } from '../../types/dominio'
import { formatarTamanhoArquivo } from '../../utils/arquivos'
import { baixarArquivo } from '../../utils/baixarArquivo'
import './DialogoArquivosDadoExterno.css'

export interface DialogoArquivosDadoExternoProps {
  /** Dado externo cujos anexos são exibidos; `null` mantém o diálogo fechado. */
  dado: DadoExterno | null
  /** Chamado ao clicar em "Fechar" ou pressionar Esc. */
  onFechar: () => void
}

export function DialogoArquivosDadoExterno({ dado, onFechar }: DialogoArquivosDadoExternoProps) {
  if (dado === null) return null
  // A chave reinicia o erro e o download em andamento ao trocar de dado.
  return <ConteudoDialogo key={dado.id} dado={dado} onFechar={onFechar} />
}

function ConteudoDialogo({ dado, onFechar }: { dado: DadoExterno; onFechar: () => void }) {
  const [erro, setErro] = useState<string | null>(null)
  const [baixando, setBaixando] = useState<number | null>(null)
  // Ref além do estado: bloqueia um segundo clique antes de a renderização refletir o download.
  const emAndamentoRef = useRef(false)
  const idLista = useId()

  async function baixar(anexo: AnexoDadoExterno) {
    if (emAndamentoRef.current) return
    emAndamentoRef.current = true
    setErro(null)
    setBaixando(anexo.id)
    try {
      const arquivo = await baixarAnexoDadoExterno(dado.id, anexo.id, { nomeReserva: anexo.nome })
      baixarArquivo(arquivo)
    } catch (falha) {
      setErro(mensagemDeErro(falha))
    } finally {
      emAndamentoRef.current = false
      setBaixando(null)
    }
  }

  return (
    <Dialogo aberto titulo={`Arquivos de ${dado.nome}`} onFechar={onFechar} className="dialogo-arquivos-dado-externo">
      {erro ? <Aviso tipo="erro">{erro}</Aviso> : null}
      <span id={idLista} className="visualmente-oculto">
        Arquivos anexos
      </span>
      <ul className="dialogo-arquivos-dado-externo__lista" aria-labelledby={idLista}>
        {dado.anexos.map((anexo) => (
          <li key={anexo.id} className="dialogo-arquivos-dado-externo__item">
            <span className="dialogo-arquivos-dado-externo__nome">{anexo.nome}</span>
            {anexo.tamanho !== null ? (
              <span className="dialogo-arquivos-dado-externo__tamanho">{formatarTamanhoArquivo(anexo.tamanho)}</span>
            ) : null}
            <Botao
              variante="contorno"
              tamanho="pequeno"
              aria-label={`Baixar ${anexo.nome}`}
              aria-disabled={baixando !== null ? true : undefined}
              onClick={() => void baixar(anexo)}
            >
              {baixando === anexo.id ? 'Baixando…' : 'Baixar'}
            </Botao>
          </li>
        ))}
      </ul>
    </Dialogo>
  )
}
