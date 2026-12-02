/**
 * Seção de vínculo do formulário de dashboard (F7.5 — RF-50, INT-02), como o dashModal do protótipo.
 *
 * - "Vincular dashboard a": dropdown com o tipo (Filiais, Cargos de colaboradores ou Colaboradores
 *   específicos), cada um com o subtexto do protótipo. Trocar o tipo limpa os itens; o mesmo tipo os mantém.
 * - Campo de itens ("Filiais vinculadas", "Cargos vinculados" ou "Colaboradores vinculados"): dropdown
 *   com busca (só cargos e colaboradores, sem acento nem maiúsculas), "Selecionar todas" (filiais) e
 *   "Limpar seleção" (mais de um item). A lista mostra só os escolhidos, na ordem da escolha.
 * - Abaixo, o resumo das imagens geradas no encerramento (quantidade com separador de milhar, F12.2): por
 *   filiais, uma imagem por filial (RF-50 alterado em 30/11/2026, D-5); por cargos e colaboradores, uma por
 *   colaborador. Com o tipo Filiais, um aviso informa que a prévia, as imagens e os PDFs são só do admin (D-5).
 * - F7.17: com `travarEmFiliais`, as opções que tiram o dashboard do vínculo Filiais ficam desabilitadas.
 * - Foco (F12.1, A4): escolher o tipo devolve o foco ao botão do tipo; escolher um item leva à busca
 *   (ou ao botão "Selecionar filial", sem busca), pelo `SeletorBusca`; remover leva ao "Remover" do
 *   próximo, ou do anterior, ou ao botão do seletor quando não sobram itens.
 *
 * - Acessibilidade (F12.9, M12 e M13): o nome acessível do botão do tipo é "Tipo de vínculo do dashboard:
 *   {tipo escolhido}"; aberto, ele aponta para a lista por `aria-controls`. ↓ no botão fechado abre a lista
 *   com o foco no tipo escolhido; ↓/↑ movem o foco entre as opções habilitadas, sem dar a volta; Enter
 *   escolhe, fecha e devolve o foco ao botão.
 *
 * As listas chegam prontas pela página e são filtradas localmente.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Botao } from '../../components/Botao'
import { ErroCampo } from '../../components/ErroCampo'
import { useFocoPendente } from '../../hooks/useFocoPendente'
import type { CargoVinculo, ColaboradorVinculo, FilialVinculo } from '../../services/dashboardsService'
import { TIPOS_VINCULO, type TipoVinculo } from '../../types/dominio'
import { formatarInteiro, normalizarBusca } from '../../utils/formato'
import { resumoImagens, type ResumoImagens, type VinculoFormulario } from './regrasDashboard'
import { ICONE_REMOVER, ICONE_SETA, SeletorBusca, type OpcaoSeletor } from '../../components/SeletorBusca'
import { moverFocoNaLista } from '../../utils/focoLista'
import './FormularioDashboard.css'

export interface SecaoVinculoProps {
  valor: VinculoFormulario
  onChange: (valor: VinculoFormulario) => void
  filiais: FilialVinculo[]
  cargos: CargoVinculo[]
  colaboradores: ColaboradorVinculo[]
  erroItens?: string | null
  /**
   * F7.17 (D-5): `true` quando quem edita não pode tirar o dashboard do vínculo Filiais (Validador editando um
   * dashboard salvo por filiais): as outras opções de tipo ficam desabilitadas, com o texto explicativo.
   */
  travarEmFiliais?: boolean
}

/** Tipo usado quando o valor ainda não tem tipo (padrão do protótipo). */
const TIPO_PADRAO: TipoVinculo = 'cargos'

const ROTULO_TIPO = 'Tipo de vínculo do dashboard'

interface TextosTipo {
  rotulo: string
  subtexto: string
  campo: string
  botao: string
  busca: { rotulo: string; placeholder: string } | null
  escolhidos: string
  vazio: string
  todosAdicionados: string
}

/** Textos de cada tipo de vínculo (protótipo dashModal). */
const TEXTOS: Readonly<Record<TipoVinculo, TextosTipo>> = {
  filiais: {
    rotulo: 'Filiais',
    subtexto: 'Gera uma imagem por filial, sem colaborador',
    campo: 'Filiais vinculadas',
    botao: 'Selecionar filial',
    busca: null,
    escolhidos: 'Filiais escolhidas',
    vazio: 'Nenhuma filial selecionada.',
    todosAdicionados: 'Todas as filiais já foram adicionadas.',
  },
  cargos: {
    rotulo: 'Cargos de colaboradores',
    subtexto: 'Gera imagens para todas as filiais',
    campo: 'Cargos vinculados',
    botao: 'Selecionar cargo de colaboradores',
    busca: { rotulo: 'Buscar cargo', placeholder: 'Buscar cargo…' },
    escolhidos: 'Cargos escolhidos',
    vazio: 'Nenhum cargo selecionado.',
    todosAdicionados: 'Todos os cargos já foram adicionados.',
  },
  colaboradores: {
    rotulo: 'Colaboradores específicos',
    subtexto: 'Gera imagens para as filiais dos colaboradores escolhidos',
    campo: 'Colaboradores vinculados',
    botao: 'Selecionar colaborador',
    busca: { rotulo: 'Buscar colaborador', placeholder: 'Buscar por nome, cargo ou filial…' },
    escolhidos: 'Colaboradores escolhidos',
    vazio: 'Nenhum colaborador selecionado.',
    todosAdicionados: 'Todos os colaboradores já foram adicionados.',
  },
}

/** F7.17 (D-5): aviso do vínculo por filiais. */
const AVISO_ACESSO_RESTRITO = 'A prévia, as imagens e os PDFs deste dashboard ficam visíveis só para administradores.'
const TEXTO_SO_ADMIN_REMOVE_FILIAIS = 'Só o administrador tira um dashboard do vínculo Filiais.'

interface ItemVinculo extends OpcaoSeletor {
  /** Textos em que a busca procura. */
  busca: string[]
}

type Painel = 'tipo' | 'itens' | null

function textoColaboradores(quantidade: number): string {
  return quantidade === 1 ? '1 colaborador' : `${quantidade} colaboradores`
}

function itensDoTipo(
  tipo: TipoVinculo,
  filiais: FilialVinculo[],
  cargos: CargoVinculo[],
  colaboradores: ColaboradorVinculo[],
): ItemVinculo[] {
  // RF-50 (30/11/2026): por filiais é uma imagem por filial, então a filial não mostra colaboradores.
  if (tipo === 'filiais') {
    return filiais.map((filial) => ({
      id: filial.codigo,
      nome: `${filial.codigo} - ${filial.nome}`,
      subtexto: '',
      busca: [filial.codigo, filial.nome],
    }))
  }
  if (tipo === 'cargos') {
    return cargos.map((cargo) => ({
      id: cargo.cargo,
      nome: cargo.cargo,
      subtexto: textoColaboradores(cargo.colaboradores),
      busca: [cargo.cargo],
    }))
  }
  return colaboradores.map((colaborador) => {
    const partes: string[] = []
    if (colaborador.cargo) partes.push(colaborador.cargo)
    if (colaborador.filial) partes.push(`Filial ${colaborador.filial}`)
    return {
      id: String(colaborador.id),
      nome: colaborador.nome,
      subtexto: partes.join(' · '),
      busca: [colaborador.nome, colaborador.cargo ?? '', colaborador.filial ?? ''],
    }
  })
}

function casaBusca(item: ItemVinculo, busca: string): boolean {
  const termo = normalizarBusca(busca).trim()
  return termo === '' || item.busca.some((texto) => normalizarBusca(texto).includes(termo))
}

/** Frases do resumo de imagens (RF-50): por filiais, uma por filial; por cargos e colaboradores, uma por colaborador. */
function frasesResumo(resumo: ResumoImagens, tipo: TipoVinculo): string[] {
  if (resumo.quantidade === 0) return ['Nenhuma imagem será gerada: não há colaboradores nos itens escolhidos.']

  const lista = resumo.filiais.join(', ')
  const local = resumo.filiais.length === 1 ? `na filial ${lista}` : `nas filiais ${lista}`
  const unidade = tipo === 'filiais' ? 'uma por filial' : 'uma por colaborador'
  return [
    resumo.quantidade === 1
      ? `No encerramento será gerada 1 imagem (${unidade}) ${local}.`
      : `No encerramento serão geradas ${formatarInteiro(resumo.quantidade)} imagens (${unidade}) ${local}.`,
  ]
}

export function SecaoVinculo({
  valor,
  onChange,
  filiais,
  cargos,
  colaboradores,
  erroItens,
  travarEmFiliais = false,
}: SecaoVinculoProps) {
  const [painel, setPainel] = useState<Painel>(null)
  const [busca, setBusca] = useState('')

  const tipo = valor.tipo === '' ? TIPO_PADRAO : valor.tipo
  const opcaoBloqueada = (opcao: TipoVinculo) => travarEmFiliais && opcao !== 'filiais'

  function alternar(qual: Exclude<Painel, null>) {
    setPainel((atual) => (atual === qual ? null : qual))
    setBusca('')
  }

  const tipoRaizRef = useRef<HTMLDivElement>(null)
  const tipoBotaoRef = useRef<HTMLButtonElement>(null)
  const tipoListaRef = useRef<HTMLDivElement>(null)
  const idListaTipo = useId()
  const focoTipo = useFocoPendente()
  const tipoAberto = painel === 'tipo'

  // Opção do tipo escolhido na lista aberta (ponto de partida do foco itinerante).
  function opcaoDoTipoAtual(): HTMLElement | null {
    return tipoListaRef.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ?? null
  }

  // Lista de tipos aberta: clique fora (botão + painel) a fecha sem mudar o tipo.
  useEffect(() => {
    if (!tipoAberto) return
    function aoPressionar(evento: Event) {
      if (evento.target instanceof Node && tipoRaizRef.current?.contains(evento.target)) return
      setPainel((atual) => (atual === 'tipo' ? null : atual))
    }
    document.addEventListener('pointerdown', aoPressionar)
    document.addEventListener('mousedown', aoPressionar)
    return () => {
      document.removeEventListener('pointerdown', aoPressionar)
      document.removeEventListener('mousedown', aoPressionar)
    }
  }, [tipoAberto])

  // Esc com a lista de tipos aberta fecha só ela (não o `Dialogo` em volta) e devolve o foco ao botão.
  // ↓ no botão fechado abre a lista com o foco no tipo escolhido; aberta, ↓/↑ movem o foco (F12.9, M12).
  function aoPressionarTeclaTipo(evento: KeyboardEvent<HTMLDivElement>) {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      if (!tipoAberto) {
        if (evento.key !== 'ArrowDown' || evento.target !== tipoBotaoRef.current) return
        evento.preventDefault()
        setPainel('tipo')
        setBusca('')
        focoTipo.agendar(() => {
          moverFocoNaLista(tipoListaRef.current, 1, opcaoDoTipoAtual())
          return null
        })
        return
      }
      evento.preventDefault()
      moverFocoNaLista(tipoListaRef.current, evento.key === 'ArrowDown' ? 1 : -1, opcaoDoTipoAtual())
      return
    }
    if (!tipoAberto || evento.key !== 'Escape') return
    evento.preventDefault()
    evento.stopPropagation()
    tipoBotaoRef.current?.focus()
    setPainel(null)
  }

  // Outro tipo limpa os itens; o mesmo tipo os mantém. Escolher fecha o painel.
  function escolherTipo(novo: TipoVinculo) {
    // F7.17: opção desabilitada não troca o vínculo nem fecha a lista.
    if (opcaoBloqueada(novo)) return
    tipoBotaoRef.current?.focus()
    setPainel(null)
    setBusca('')
    if (novo !== valor.tipo) onChange({ tipo: novo, itens: [] })
  }

  return (
    <div className="formulario-dashboard__secao">
      <div className="formulario-dashboard__campo">
        <span className="formulario-dashboard__rotulo">Vincular dashboard a</span>
        <div ref={tipoRaizRef} className="seletor-busca" onKeyDown={aoPressionarTeclaTipo}>
          <button
            ref={tipoBotaoRef}
            type="button"
            className="seletor-busca__botao foco-anel"
            aria-label={`${ROTULO_TIPO}: ${TEXTOS[tipo].rotulo}`}
            aria-haspopup="listbox"
            aria-expanded={painel === 'tipo'}
            aria-controls={painel === 'tipo' ? idListaTipo : undefined}
            onClick={() => alternar('tipo')}
          >
            <span className="seletor-busca__valor">{TEXTOS[tipo].rotulo}</span>
            {ICONE_SETA}
          </button>
          {painel === 'tipo' ? (
            <div className="seletor-busca__painel">
              <div ref={tipoListaRef} id={idListaTipo} role="listbox" aria-label={ROTULO_TIPO} className="seletor-busca__opcoes">
                {TIPOS_VINCULO.map((opcao) => (
                  <button
                    key={opcao}
                    type="button"
                    role="option"
                    aria-selected={opcao === tipo}
                    disabled={opcaoBloqueada(opcao)}
                    className={
                      opcao === tipo
                        ? 'seletor-busca__opcao seletor-busca__opcao--atual foco-anel'
                        : 'seletor-busca__opcao foco-anel'
                    }
                    onClick={() => escolherTipo(opcao)}
                  >
                    <span>{TEXTOS[opcao].rotulo}</span>
                    <small>{TEXTOS[opcao].subtexto}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        {travarEmFiliais ? <p className="formulario-dashboard__resumo">{TEXTO_SO_ADMIN_REMOVE_FILIAIS}</p> : null}
        {tipo === 'filiais' ? <p className="formulario-dashboard__resumo">{AVISO_ACESSO_RESTRITO}</p> : null}
      </div>
      <GrupoItens
        tipo={tipo}
        valor={valor}
        onChange={onChange}
        itens={itensDoTipo(tipo, filiais, cargos, colaboradores)}
        colaboradores={colaboradores}
        aberto={painel === 'itens'}
        onAlternar={() => alternar('itens')}
        onFechar={() => setPainel(null)}
        busca={busca}
        onBusca={setBusca}
        erroItens={erroItens}
      />
    </div>
  )
}

interface GrupoItensProps {
  tipo: TipoVinculo
  valor: VinculoFormulario
  onChange: (valor: VinculoFormulario) => void
  itens: ItemVinculo[]
  colaboradores: ColaboradorVinculo[]
  aberto: boolean
  onAlternar: () => void
  onFechar: () => void
  busca: string
  onBusca: (texto: string) => void
  erroItens?: string | null
}

function GrupoItens({
  tipo,
  valor,
  onChange,
  itens,
  colaboradores,
  aberto,
  onAlternar,
  onFechar,
  busca,
  onBusca,
  erroItens,
}: GrupoItensProps) {
  const idRotulo = useId()
  const botaoSeletorRef = useRef<HTMLButtonElement>(null)
  const listaRef = useRef<HTMLUListElement>(null)
  const focoPendente = useFocoPendente()

  // Foco depois de remover: o "Remover" da posição `indice` (na lista já sem o item removido); -1 = botão do seletor.
  function focarAposRemover(indice: number) {
    focoPendente.agendar(() => {
      const botoes = listaRef.current?.querySelectorAll<HTMLButtonElement>('.formulario-dashboard__remover')
      return (indice >= 0 ? botoes?.[indice] : undefined) ?? botaoSeletorRef.current
    })
  }

  const textos = TEXTOS[tipo]
  const itensDoValor = valor.tipo === tipo ? valor.itens : []
  // Item escolhido fora da lista carregada aparece pelo próprio código (sem subtexto), para poder ser removido.
  const escolhidos = itensDoValor.map(
    (id): ItemVinculo => itens.find((opcao) => opcao.id === id) ?? { id, nome: id, subtexto: '', busca: [id] },
  )
  const conhecidos = escolhidos.filter((item) => itens.some((opcao) => opcao.id === item.id))
  const naoEscolhidos = itens.filter((item) => !itensDoValor.includes(item.id))
  const opcoes = textos.busca ? naoEscolhidos.filter((item) => casaBusca(item, busca)) : naoEscolhidos
  const temTodas = tipo === 'filiais' && naoEscolhidos.length > 0

  let mensagemVazia: string | null = null
  if (naoEscolhidos.length === 0) mensagemVazia = textos.todosAdicionados
  else if (opcoes.length === 0) mensagemVazia = 'Nenhum resultado para a busca.'

  // Só os itens conhecidos entram no resumo (itens fora das listas são ignorados).
  const resumo =
    conhecidos.length > 0
      ? frasesResumo(resumoImagens({ tipo, itens: conhecidos.map((item) => item.id) }, colaboradores), tipo)
      : []

  // Escolher mantém o dropdown aberto, para escolher outros itens.
  function escolher(id: string) {
    onChange({ tipo, itens: [...itensDoValor, id] })
  }

  function selecionarTodas() {
    onChange({ tipo, itens: itens.map((item) => item.id) })
  }

  // "Limpar seleção" some junto com os itens: o foco vai para o botão do seletor.
  function limparSelecao() {
    focarAposRemover(-1)
    onChange({ tipo, itens: [] })
  }

  function remover(id: string) {
    const posicao = escolhidos.findIndex((item) => item.id === id)
    const restantes = escolhidos.length - 1
    focarAposRemover(restantes === 0 ? -1 : Math.min(posicao, restantes - 1))
    onChange({ tipo, itens: itensDoValor.filter((item) => item !== id) })
  }


  return (
    <div className="formulario-dashboard__campo" role="group" aria-labelledby={idRotulo}>
      <div className="formulario-dashboard__campo-cabecalho">
        <span id={idRotulo} className="formulario-dashboard__rotulo">
          {textos.campo}
        </span>
        <span className="formulario-dashboard__acoes-campo">
          {temTodas ? (
            <Botao variante="link" tamanho="pequeno" className="formulario-dashboard__link" onClick={selecionarTodas}>
              Selecionar todas
            </Botao>
          ) : null}
          {itensDoValor.length > 1 ? (
            <Botao variante="link" tamanho="pequeno" className="formulario-dashboard__link" onClick={limparSelecao}>
              Limpar seleção
            </Botao>
          ) : null}
        </span>
      </div>
      <SeletorBusca
        textoBotao={textos.botao}
        aberto={aberto}
        onAlternar={onAlternar}
        rotuloBusca={textos.busca?.rotulo}
        placeholderBusca={textos.busca?.placeholder}
        busca={busca}
        onBusca={onBusca}
        rotuloLista={textos.campo}
        acaoInicial={
          temTodas
            ? {
                nome: `Selecionar todas as filiais (${itens.length})`,
                subtexto: 'Adiciona todas as filiais de uma vez',
                onEscolher: () => {
                  selecionarTodas()
                  onFechar()
                },
              }
            : null
        }
        opcoes={opcoes}
        mensagemVazia={mensagemVazia}
        onEscolher={escolher}
        refBotao={botaoSeletorRef}
      />
      <div className="formulario-dashboard__selecionados">
        {escolhidos.length === 0 ? (
          <p className="formulario-dashboard__vazio">{textos.vazio}</p>
        ) : (
          <ul ref={listaRef} className="formulario-dashboard__lista" aria-label={textos.escolhidos}>
            {escolhidos.map((item) => (
              <li key={item.id} className="formulario-dashboard__escolhido">
                <span className="formulario-dashboard__escolhido-texto">
                  <span>{item.nome}</span>
                  {item.subtexto ? <small>{item.subtexto}</small> : null}
                </span>
                <button
                  type="button"
                  className="formulario-dashboard__remover foco-anel"
                  aria-label={`Remover ${item.nome}`}
                  onClick={() => remover(item.id)}
                >
                  {ICONE_REMOVER}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ErroCampo mensagem={erroItens} />
      {resumo.map((frase) => (
        <p key={frase} className="formulario-dashboard__resumo">
          {frase}
        </p>
      ))}
    </div>
  )
}
