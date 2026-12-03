import { render, screen, within } from '@testing-library/react'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import { describe, expect, it, vi } from 'vitest'
import { paraApontamento } from '../../services/adaptadores'
import {
  APONTAMENTO_CHAMADOS_API,
  APONTAMENTO_CONCILIACAO_API,
  APONTAMENTO_RELATORIO_API,
  APONTAMENTO_ROTEIRO_API,
  APONTAMENTO_TREINAMENTOS_API,
  NOMES_APONTAMENTOS,
  apontamentosApi,
} from '../../test/apontamentosFalsos'
import { abrirMenuAcoes, escolherAcao, itensDoMenuAcoes, rotuloAcoesApontamento } from '../../test/menuAcoes'
import type { Apontamento } from '../../types/dominio'
import { TabelaApontamentos, type TabelaApontamentosProps } from './TabelaApontamentos'

const APONTAMENTOS: Apontamento[] = apontamentosApi().map(paraApontamento)
const ROTEIRO = paraApontamento(APONTAMENTO_ROTEIRO_API)
const CONCILIACAO = paraApontamento(APONTAMENTO_CONCILIACAO_API)
const TREINAMENTOS = paraApontamento(APONTAMENTO_TREINAMENTOS_API)
const CHAMADOS = paraApontamento(APONTAMENTO_CHAMADOS_API)
const RELATORIO = paraApontamento(APONTAMENTO_RELATORIO_API)

const COLUNAS = ['Nome', 'Tipo', 'Tipo de valor', 'Situação', 'Indicadores', 'Cadastro', 'Ações']
const COL_ACOES = 6

/** Apontamentos com `situacaoAlteradaEm` preenchido (as únicas linhas com detalhes). */
const COM_DETALHES = ['Conciliação bancária concluída', 'Relatório mensal entregue']
const SEM_DETALHES = ['Roteiro de visitas elaborado', 'Horas de treinamento realizadas', 'Chamados resolvidos no prazo']

describe('F4.2 — TabelaApontamentos (tabela da listagem de apontamentos)', () => {
  function renderizar(props: Partial<Omit<TabelaApontamentosProps, 'onAlterarSituacao' | 'onExcluir'>> = {}) {
    const onAlterarSituacao = vi.fn<(apontamento: Apontamento) => void>()
    const onExcluir = vi.fn<(apontamento: Apontamento) => void>()
    const { unmount } = render(
      <TabelaApontamentos
        apontamentos={props.apontamentos ?? APONTAMENTOS}
        podeAlterarSituacao={props.podeAlterarSituacao ?? true}
        podeExcluir={props.podeExcluir ?? true}
        onAlterarSituacao={onAlterarSituacao}
        onExcluir={onExcluir}
        textoVazio={props.textoVazio}
      />,
    )
    return { onAlterarSituacao, onExcluir, unmount }
  }

  function tabela() {
    return screen.getByRole('table', { name: 'Apontamentos' })
  }

  /** Linhas de dados (sem o cabeçalho e sem linhas de detalhes). */
  function linhasDeDados() {
    return within(tabela())
      .getAllByRole('row')
      .slice(1)
      .filter((linha) => !linha.classList.contains('tabela__detalhes'))
  }

  function linhaDoApontamento(nome: string): HTMLElement {
    const linha = screen.getByText(nome).closest('tr')
    if (!linha) throw new Error(`Linha do apontamento "${nome}" não encontrada`)
    return linha
  }

  function celula(nome: string, indice: number): HTMLElement {
    return within(linhaDoApontamento(nome)).getAllByRole('cell')[indice]
  }

  /** Linha de detalhes logo abaixo da linha do apontamento, ou `null` se estiver recolhida. */
  function detalhesDe(nome: string): HTMLElement | null {
    const proxima = linhaDoApontamento(nome).nextElementSibling as HTMLElement | null
    return proxima && proxima.classList.contains('tabela__detalhes') ? proxima : null
  }

  async function verDetalhes(user: Usuario, nome: string): Promise<HTMLElement> {
    await escolherAcao(user, rotuloAcoesApontamento(nome), 'Ver detalhes')
    const detalhes = detalhesDe(nome)
    if (!detalhes) throw new Error(`Detalhes de "${nome}" não foram abertos`)
    return detalhes
  }

  it('estrutura: legenda "Apontamentos" e só as colunas Nome, Tipo, Tipo de valor, Situação, Indicadores, Cadastro e Ações; apontamentos na ordem recebida, com os detalhes recolhidos; sem coluna nem botão "Expandir detalhes"; um menu "Ações do apontamento {nome}" (aria-haspopup="menu") por linha e nenhum botão solto de Desativar/Ativar/Excluir', () => {
    renderizar()

    expect(within(tabela()).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual(COLUNAS)
    expect(within(linhaDoApontamento('Conciliação bancária concluída')).getAllByRole('cell')).toHaveLength(COLUNAS.length)
    expect(linhasDeDados()).toHaveLength(5)
    for (const [indice, nome] of NOMES_APONTAMENTOS.entries()) {
      expect(within(within(linhasDeDados()[indice]).getAllByRole('cell')[0]).getByText(nome)).toBeInTheDocument()
      expect(detalhesDe(nome)).toBeNull()
      const gatilho = within(celula(nome, COL_ACOES)).getByRole('button', { name: rotuloAcoesApontamento(nome) })
      expect(gatilho).toHaveAttribute('aria-haspopup', 'menu')
    }
    expect(screen.queryByRole('button', { name: /^(Expandir|Recolher) detalhes$/ })).not.toBeInTheDocument()
    expect(within(tabela()).queryByRole('columnheader', { name: 'Detalhes' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Desativar|Ativar|Excluir) apontamento / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Desativar|Ativar|Excluir)$/ })).not.toBeInTheDocument()
  })

  it('textoVazio aparece só com a lista vazia (sem nenhum botão)', () => {
    const { unmount } = renderizar({ apontamentos: [], textoVazio: 'Nenhum apontamento cadastrado.' })
    expect(within(tabela()).getByText('Nenhum apontamento cadastrado.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    unmount()

    renderizar({ apontamentos: [CHAMADOS], textoVazio: 'Nenhum apontamento encontrado para os filtros.' })
    expect(screen.queryByText('Nenhum apontamento encontrado para os filtros.')).not.toBeInTheDocument()
    expect(screen.getByText('Chamados resolvidos no prazo')).toBeInTheDocument()
  })

  it('coluna Nome: descrição abaixo do nome (sem "null" nem texto inventado quando não há); etiquetas "Vinculado a dashboard" (dourada) e "Desativado, mas usado em indicador ativo" (alerta) só nos apontamentos certos', () => {
    renderizar()

    const roteiro = celula('Roteiro de visitas elaborado', 0)
    expect(within(roteiro).getByText('Roteiro de visitas elaborado')).toBeInTheDocument()
    expect(within(roteiro).getByText('Percentual de vendedores com roteiro semanal entregue.')).toBeInTheDocument()
    const semDescricao = celula('Horas de treinamento realizadas', 0)
    expect(semDescricao).not.toHaveTextContent('null')
    expect(semDescricao).not.toHaveTextContent('undefined')
    expect(within(semDescricao).queryByText(/Sem descrição/i)).not.toBeInTheDocument()

    expect(within(roteiro).getByText('Vinculado a dashboard')).toHaveClass('etiqueta', 'etiqueta--dourado')
    expect(screen.getAllByText('Vinculado a dashboard')).toHaveLength(1)
    const problema = within(celula('Conciliação bancária concluída', 0)).getByText('Desativado, mas usado em indicador ativo')
    expect(problema).toHaveClass('etiqueta', 'etiqueta--alerta')
    expect(screen.getAllByText('Desativado, mas usado em indicador ativo')).toHaveLength(1)
  })

  it('demais colunas: Tipo; Tipo de valor em pt-BR; Situação "Ativo" (sucesso) ou "Inativo" (neutro); Indicadores separados por ", " ou "—"; Cadastro com data/hora pt-BR e "por {autor}"', () => {
    renderizar()

    expect(celula('Roteiro de visitas elaborado', 1)).toHaveTextContent('Comercial')
    expect(celula('Chamados resolvidos no prazo', 1)).toHaveTextContent('Tecnologia da Informação')
    expect(celula('Roteiro de visitas elaborado', 2)).toHaveTextContent(/^Porcentagem$/)
    expect(celula('Horas de treinamento realizadas', 2)).toHaveTextContent(/^Numeral$/)
    expect(celula('Conciliação bancária concluída', 2)).toHaveTextContent(/^Booleano$/)
    expect(within(celula('Roteiro de visitas elaborado', 3)).getByText('Ativo')).toHaveClass('etiqueta', 'etiqueta--sucesso')
    expect(within(celula('Conciliação bancária concluída', 3)).getByText('Inativo')).toHaveClass('etiqueta', 'etiqueta--neutro')
    expect(celula('Horas de treinamento realizadas', 4)).toHaveTextContent('Capacitação, Desenvolvimento de equipe')
    expect(celula('Roteiro de visitas elaborado', 4)).toHaveTextContent(/^Cobertura de visitas$/)
    expect(celula('Chamados resolvidos no prazo', 4)).toHaveTextContent(/^—$/)
    expect(celula('Roteiro de visitas elaborado', 5)).toHaveTextContent('02/10/2026 09:15')
    expect(celula('Roteiro de visitas elaborado', 5)).toHaveTextContent('por Maria Souza')
    expect(celula('Conciliação bancária concluída', 5)).toHaveTextContent('15/09/2026 14:30')
    expect(celula('Conciliação bancária concluída', 5)).toHaveTextContent('por João Lima')
  })

  it('Indicadores vindos só como nomes (id null) mostram "Margem, Ticket médio" (alteração de 09/11/2026)', () => {
    const margem: Apontamento = {
      ...CHAMADOS,
      indicadores: [
        { id: null, nome: 'Margem' },
        { id: null, nome: 'Ticket médio' },
      ],
    }
    renderizar({ apontamentos: [margem, ROTEIRO] })

    expect(celula('Chamados resolvidos no prazo', 4)).toHaveTextContent(/^Margem, Ticket médio$/)
    expect(celula('Roteiro de visitas elaborado', 4)).toHaveTextContent(/^Cobertura de visitas$/)
  })

  it('"Ver detalhes" (RNF-01) mostra "Situação alterada em {data} por {usuário}" só naquela linha, sem chamar callback; o item vira "Ocultar detalhes" só na linha aberta; duas linhas podem ficar abertas e recolher uma não afeta a outra; recolhida, o item volta a "Ver detalhes"', async () => {
    const user = usuarioRapido()
    const { onAlterarSituacao, onExcluir } = renderizar()

    expect(screen.queryByText(/Situação alterada em/)).not.toBeInTheDocument()
    const conciliacao = await verDetalhes(user, 'Conciliação bancária concluída')
    expect(within(conciliacao).getByText('Situação alterada em 20/10/2026 11:05 por Ana Costa')).toBeInTheDocument()
    expect(detalhesDe('Relatório mensal entregue')).toBeNull()
    expect(onAlterarSituacao).not.toHaveBeenCalled()
    expect(onExcluir).not.toHaveBeenCalled()
    expect((await itensDoMenuAcoes(user, rotuloAcoesApontamento('Relatório mensal entregue')))[0]).toBe('Ver detalhes')

    const relatorio = await verDetalhes(user, 'Relatório mensal entregue')
    expect(within(relatorio).getByText('Situação alterada em 28/10/2026 10:00 por Maria Souza')).toBeInTheDocument()
    expect(detalhesDe('Conciliação bancária concluída')).not.toBeNull()

    const menu = await abrirMenuAcoes(user, rotuloAcoesApontamento('Conciliação bancária concluída'))
    expect(within(menu).queryByRole('menuitem', { name: 'Ver detalhes' })).not.toBeInTheDocument()
    await user.click(within(menu).getByRole('menuitem', { name: 'Ocultar detalhes' }))

    expect(detalhesDe('Conciliação bancária concluída')).toBeNull()
    expect(screen.queryByText(/por Ana Costa/)).not.toBeInTheDocument()
    expect(detalhesDe('Relatório mensal entregue')).not.toBeNull()
    expect((await itensDoMenuAcoes(user, rotuloAcoesApontamento('Conciliação bancária concluída')))[0]).toBe('Ver detalhes')
  })

  describe('itens do menu de ações por permissão e por existência de detalhes', () => {
    it('com todas as permissões: "Ver detalhes" (só com situação alterada), Desativar/Ativar e "Excluir" (perigo), nesta ordem; nunca "Editar" (RF-20)', async () => {
      const user = usuarioRapido()
      renderizar()

      expect(screen.queryByRole('button', { name: /editar/i })).not.toBeInTheDocument()
      for (const nome of SEM_DETALHES) {
        expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(nome))).toEqual(['Desativar', 'Excluir'])
      }
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento('Relatório mensal entregue'))).toEqual(['Ver detalhes', 'Ativar', 'Excluir'])
      const menu = await abrirMenuAcoes(user, rotuloAcoesApontamento('Conciliação bancária concluída'))
      expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual(['Ver detalhes', 'Ativar', 'Excluir'])
      expect(within(menu).getByRole('menuitem', { name: 'Excluir' })).toHaveClass('menu-acoes__item--perigo')
      expect(within(menu).getByRole('menuitem', { name: 'Ativar' })).not.toHaveClass('menu-acoes__item--perigo')
      expect(within(menu).getByRole('menuitem', { name: 'Ver detalhes' })).not.toHaveClass('menu-acoes__item--perigo')
    })

    it('só com podeAlterarSituacao: "Desativar" nos ativos e "Ativar" nos inativos, sem "Excluir"', async () => {
      const user = usuarioRapido()
      renderizar({ podeExcluir: false })

      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento('Chamados resolvidos no prazo'))).toEqual(['Desativar'])
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento('Relatório mensal entregue'))).toEqual(['Ver detalhes', 'Ativar'])
    })

    it('só com podeExcluir: "Excluir" em todas as linhas, sem Desativar/Ativar', async () => {
      const user = usuarioRapido()
      renderizar({ podeAlterarSituacao: false })

      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento('Chamados resolvidos no prazo'))).toEqual(['Excluir'])
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento('Relatório mensal entregue'))).toEqual(['Ver detalhes', 'Excluir'])
    })

    it('sem nenhuma permissão: linhas com detalhes têm só "Ver detalhes"; sem detalhes, a célula Ações fica vazia (sem menu)', async () => {
      const user = usuarioRapido()
      renderizar({ podeAlterarSituacao: false, podeExcluir: false })

      for (const nome of SEM_DETALHES) {
        const acoes = celula(nome, COL_ACOES)
        expect(within(acoes).queryByRole('button')).not.toBeInTheDocument()
        expect(acoes).toHaveTextContent(/^$/)
      }
      expect(screen.getAllByRole('button', { name: /^Ações do apontamento / })).toHaveLength(COM_DETALHES.length)
      for (const nome of COM_DETALHES) {
        expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(nome), celula(nome, COL_ACOES))).toEqual(['Ver detalhes'])
      }
    })
  })

  it('callbacks: "Desativar" e "Ativar" chamam onAlterarSituacao e "Excluir" chama onExcluir com o apontamento da linha (inclusive com indicadores, vinculado a dashboard ou desativado-mas-usado — o bloqueio é decidido no diálogo); escolher fecha o menu e devolve o foco ao gatilho', async () => {
    const user = usuarioRapido()
    const { onAlterarSituacao, onExcluir } = renderizar()

    await escolherAcao(user, rotuloAcoesApontamento('Chamados resolvidos no prazo'), 'Desativar')
    expect(onAlterarSituacao).toHaveBeenCalledWith(CHAMADOS)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: rotuloAcoesApontamento('Chamados resolvidos no prazo') })).toHaveFocus()

    await escolherAcao(user, rotuloAcoesApontamento('Relatório mensal entregue'), 'Ativar')
    expect(onAlterarSituacao).toHaveBeenCalledTimes(2)
    expect(onAlterarSituacao).toHaveBeenLastCalledWith(RELATORIO)
    expect(onAlterarSituacao.mock.calls[1][0]).toBe(APONTAMENTOS[4])
    expect(onExcluir).not.toHaveBeenCalled()

    await escolherAcao(user, rotuloAcoesApontamento('Horas de treinamento realizadas'), 'Excluir')
    await escolherAcao(user, rotuloAcoesApontamento('Roteiro de visitas elaborado'), 'Excluir')
    await escolherAcao(user, rotuloAcoesApontamento('Conciliação bancária concluída'), 'Excluir')
    expect(onExcluir.mock.calls.map(([apontamento]) => apontamento)).toEqual([TREINAMENTOS, ROTEIRO, CONCILIACAO])
    expect(onAlterarSituacao).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: rotuloAcoesApontamento('Conciliação bancária concluída') })).toHaveFocus()
  })
})
