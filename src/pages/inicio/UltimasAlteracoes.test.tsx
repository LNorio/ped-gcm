import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { UltimaAlteracaoInicio } from '../../types/dominio'
import { formatarNumero, formatarPercentual } from '../../utils/formato'
import { UltimasAlteracoes } from './UltimasAlteracoes'

function alteracao(parcial: Partial<UltimaAlteracaoInicio> = {}): UltimaAlteracaoInicio {
  return {
    acao: 'correcao',
    apontamento: 'Cobertura de clientes',
    competencia: '2026-10-01',
    filial: '101',
    valorAnterior: 5,
    valorNovo: 6.5,
    data: '2026-11-12 14:30:00',
    usuario: 'Ana Costa',
    tipoValor: null,
    ...parcial,
  }
}

const regiao = () => screen.getByRole('region', { name: 'Últimas alterações em apontamentos' })
const itens = () => within(regiao()).getAllByRole('listitem')

/**
 * F11.5 — "Últimas alterações em apontamentos" do Início (`src/pages/inicio/UltimasAlteracoes.tsx`; RF-11).
 *
 * Props: `{ alteracoes: UltimaAlteracaoInicio[] }`. Card (região) com o título "Últimas alterações em
 * apontamentos" e uma lista com as alterações na ordem recebida (mais recente primeiro), **no máximo 6**.
 * Cada item mostra:
 * - a ação por extenso ("Lançamento" ou "Correção", numa etiqueta);
 * - o nome do apontamento;
 * - "Competência {MM/AAAA} · Filial {código} · {anterior} → {novo}" — sem valor anterior (`null`, como no
 *   lançamento), só o novo: "Competência 10/2026 · Filial 100 · 451.590,62"; números em pt-BR com 2 casas
 *   (RN-10) e booleanos como "Sim"/"Não";
 * - "{dd/mm/aaaa hh:mm} · {usuário}".
 * Sem alterações: "Nenhum lançamento registrado ainda.".
 */
describe('F11.5 — UltimasAlteracoes (últimas alterações em apontamentos)', () => {
  it('região com o título e um item por alteração, na ordem recebida', () => {
    render(
      <UltimasAlteracoes
        alteracoes={[alteracao(), alteracao({ acao: 'lancamento', apontamento: 'Faturamento líquido', valorAnterior: null })]}
      />,
    )

    expect(within(regiao()).getByRole('heading', { name: 'Últimas alterações em apontamentos' })).toBeInTheDocument()
    const [primeira, segunda] = itens()
    expect(itens()).toHaveLength(2)
    expect(within(primeira).getByText('Cobertura de clientes')).toBeInTheDocument()
    expect(within(segunda).getByText('Faturamento líquido')).toBeInTheDocument()
  })

  it('correção numérica: ação, apontamento, competência, filial, anterior → novo, data e usuário', () => {
    render(<UltimasAlteracoes alteracoes={[alteracao()]} />)

    const [item] = itens()
    expect(within(item).getByText('Correção')).toBeInTheDocument()
    expect(within(item).getByText('Cobertura de clientes')).toBeInTheDocument()
    expect(within(item).getByText(`Competência 10/2026 · Filial 101 · ${formatarNumero(5)} → ${formatarNumero(6.5)}`)).toBeInTheDocument()
    expect(within(item).getByText('12/11/2026 14:30 · Ana Costa')).toBeInTheDocument()
  })

  it('valores em pt-BR com 2 casas (vírgula decimal e ponto de milhar)', () => {
    render(<UltimasAlteracoes alteracoes={[alteracao({ valorAnterior: 1000, valorNovo: 451590.62 })]} />)

    expect(formatarNumero(451590.62)).toBe('451.590,62')
    expect(within(itens()[0]).getByText('Competência 10/2026 · Filial 101 · 1.000,00 → 451.590,62')).toBeInTheDocument()
  })

  it('lançamento sem valor anterior: "Lançamento" e só o valor novo', () => {
    render(
      <UltimasAlteracoes
        alteracoes={[
          alteracao({
            acao: 'lancamento',
            apontamento: 'Faturamento líquido',
            filial: '100',
            valorAnterior: null,
            valorNovo: 451590.62,
            data: '2026-11-12 10:05:00',
            usuario: 'Bruno Lima',
          }),
        ]}
      />,
    )

    const [item] = itens()
    expect(within(item).getByText('Lançamento')).toBeInTheDocument()
    expect(within(item).getByText('Competência 10/2026 · Filial 100 · 451.590,62')).toBeInTheDocument()
    expect(within(item).queryByText(/→/)).not.toBeInTheDocument()
    expect(within(item).getByText('12/11/2026 10:05 · Bruno Lima')).toBeInTheDocument()
  })

  it('valores booleanos como "Não → Sim"', () => {
    render(
      <UltimasAlteracoes
        alteracoes={[alteracao({ apontamento: 'Loja auditada', filial: '102', valorAnterior: false, valorNovo: true })]}
      />,
    )

    expect(within(itens()[0]).getByText('Competência 10/2026 · Filial 102 · Não → Sim')).toBeInTheDocument()
  })

  it('mostra no máximo as 6 primeiras (mais recentes) alterações recebidas', () => {
    const sete = Array.from({ length: 7 }, (_, indice) => alteracao({ apontamento: `Apontamento ${indice + 1}` }))

    render(<UltimasAlteracoes alteracoes={sete} />)

    expect(itens()).toHaveLength(6)
    expect(within(itens()[5]).getByText('Apontamento 6')).toBeInTheDocument()
    expect(screen.queryByText('Apontamento 7')).not.toBeInTheDocument()
  })

  it('sem alterações: "Nenhum lançamento registrado ainda."', () => {
    render(<UltimasAlteracoes alteracoes={[]} />)

    expect(within(regiao()).getByText('Nenhum lançamento registrado ainda.')).toBeInTheDocument()
    expect(within(regiao()).queryAllByRole('listitem')).toHaveLength(0)
  })
})

/**
 * F11.5 (F12.12* do plano, RNF-04) — valores das últimas alterações formatados pelo `tipoValor`
 * (`"tipo de valor"` de `GET /api/ped/inicio`, Swagger de 25/11/2026), no padrão do Preenchimento
 * (`formatarValorLancamento`):
 * - `porcentagem`: `formatarPercentual` — "5,00% → 6,50%"; só o novo no lançamento: "12,50%";
 * - `numeral`: `formatarNumero` com 2 casas — "1.234,50 → 1.300,00";
 * - `booleano`: "Sim"/"Não" — "Não → Sim";
 * - `tipoValor` `null` (resposta sem o campo): o formato atual (número com 2 casas, sem "%"; booleano
 *   Sim/Não).
 * O restante do texto não muda: "Competência {MM/AAAA} · Filial {código} · {anterior} → {novo}".
 */
describe('F11.5 — UltimasAlteracoes: valores formatados pelo tipo de valor', () => {
  it('porcentagem: anterior e novo com "%" (formatarPercentual)', () => {
    render(<UltimasAlteracoes alteracoes={[alteracao({ tipoValor: 'porcentagem' })]} />)

    expect(formatarPercentual(5)).toBe('5,00%')
    expect(within(itens()[0]).getByText('Competência 10/2026 · Filial 101 · 5,00% → 6,50%')).toBeInTheDocument()
  })

  it('porcentagem no lançamento sem valor anterior: só o novo, com "%"', () => {
    render(
      <UltimasAlteracoes
        alteracoes={[alteracao({ acao: 'lancamento', tipoValor: 'porcentagem', valorAnterior: null, valorNovo: 12.5 })]}
      />,
    )

    const [item] = itens()
    expect(within(item).getByText('Competência 10/2026 · Filial 101 · 12,50%')).toBeInTheDocument()
    expect(within(item).queryByText(/→/)).not.toBeInTheDocument()
  })

  it('numeral: número em pt-BR com 2 casas, sem "%"', () => {
    render(<UltimasAlteracoes alteracoes={[alteracao({ tipoValor: 'numeral', valorAnterior: 1234.5, valorNovo: 1300 })]} />)

    expect(within(itens()[0]).getByText('Competência 10/2026 · Filial 101 · 1.234,50 → 1.300,00')).toBeInTheDocument()
    expect(within(itens()[0]).queryByText(/%/)).not.toBeInTheDocument()
  })

  it('booleano: "Não → Sim"', () => {
    render(
      <UltimasAlteracoes
        alteracoes={[alteracao({ tipoValor: 'booleano', apontamento: 'Loja auditada', filial: '102', valorAnterior: false, valorNovo: true })]}
      />,
    )

    expect(within(itens()[0]).getByText('Competência 10/2026 · Filial 102 · Não → Sim')).toBeInTheDocument()
  })

  it('sem tipo de valor (null): mantém o formato atual, número com 2 casas e sem "%"', () => {
    render(<UltimasAlteracoes alteracoes={[alteracao({ tipoValor: null })]} />)

    expect(
      within(itens()[0]).getByText(`Competência 10/2026 · Filial 101 · ${formatarNumero(5)} → ${formatarNumero(6.5)}`),
    ).toBeInTheDocument()
    expect(within(itens()[0]).queryByText(/%/)).not.toBeInTheDocument()
  })

  it('cada alteração usa o próprio tipo: porcentagem e numeral na mesma lista', () => {
    render(
      <UltimasAlteracoes
        alteracoes={[
          alteracao({ tipoValor: 'porcentagem' }),
          alteracao({ apontamento: 'Faturamento líquido', filial: '100', tipoValor: 'numeral', valorAnterior: 1000, valorNovo: 451590.62 }),
        ]}
      />,
    )

    const [porcentagem, numeral] = itens()
    expect(within(porcentagem).getByText('Competência 10/2026 · Filial 101 · 5,00% → 6,50%')).toBeInTheDocument()
    expect(within(numeral).getByText('Competência 10/2026 · Filial 100 · 1.000,00 → 451.590,62')).toBeInTheDocument()
  })
})
