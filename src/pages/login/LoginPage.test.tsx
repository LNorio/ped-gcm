import { render, screen } from '@testing-library/react'
import { colar, usuarioRapido, type Usuario } from '../../test/usuario'
import { useState, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../services/api'
import { SessaoContexto, type Sessao } from '../../sessao/SessaoProvider'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { sessaoFalsa } from '../../test/sessaoFalsa'
import { LoginPage } from './LoginPage'

/** Emula o contrato do provider: ao falhar, `entrar` expõe a mensagem em `erro` e rejeita. */
function ProvedorComErro({ entrar, children }: { entrar: Sessao['entrar']; children: ReactNode }) {
  const [erro, setErro] = useState<string | null>(null)
  const sessao = sessaoFalsa({
    estado: 'anonimo',
    acesso: null,
    erro,
    entrar: async (usuario, senha) => {
      try {
        await entrar(usuario, senha)
        setErro(null)
      } catch (falha) {
        setErro(falha instanceof ApiError ? falha.mensagem : 'Erro desconhecido')
        throw falha
      }
    },
  })
  return <SessaoContexto.Provider value={sessao}>{children}</SessaoContexto.Provider>
}

function Telas() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<h1>Página inicial</h1>} />
    </Routes>
  )
}

function renderizar(sessao: Partial<Sessao> = {}) {
  return render(
    <ProvedorSessaoFalso sessao={{ estado: 'anonimo', acesso: null, ...sessao }}>
      <MemoryRouter initialEntries={['/login']}>
        <Telas />
      </MemoryRouter>
    </ProvedorSessaoFalso>,
  )
}

/** Preenche usuário e senha de uma vez (a digitação em si não é o que se testa aqui). */
async function preencher(user: Usuario, usuario = 'fulano', senha = 'segredo') {
  await colar(user, screen.getByLabelText('Usuário'), usuario)
  await colar(user, screen.getByLabelText('Senha'), senha)
}

function renderizarComErro(entrar: Sessao['entrar']) {
  return render(
    <ProvedorComErro entrar={entrar}>
      <MemoryRouter initialEntries={['/login']}>
        <Telas />
      </MemoryRouter>
    </ProvedorComErro>,
  )
}

describe('F2.2 — Tela de login', () => {
  it('conteúdo do protótipo: marca, etiqueta "PED", título, subtítulo, campos "Usuário" e "Senha", botão "Entrar" e rodapé institucional', () => {
    renderizar()

    expect(screen.getByRole('img', { name: 'Comercial Mariano' })).toBeInTheDocument()
    expect(screen.getByText('PED')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
    expect(screen.getByText('Cadastro, preenchimento e fechamento')).toBeInTheDocument()

    const usuario = screen.getByLabelText('Usuário')
    expect(usuario).toHaveAttribute('placeholder', 'Seu login')
    expect(usuario).toHaveAttribute('type', 'text')
    const senha = screen.getByLabelText('Senha')
    expect(senha).toHaveAttribute('placeholder', 'Sua senha')
    expect(senha).toHaveAttribute('type', 'password')

    const botao = screen.getByRole('button', { name: 'Entrar' })
    expect(botao).toHaveAttribute('type', 'submit')
    expect(botao).toBeEnabled()

    expect(screen.getByRole('contentinfo')).toHaveTextContent('Desenvolvido pelo Departamento de TI do Grupo Comercial Mariano')
  })

  it('"Mostrar senha" troca o campo para texto e vira "Ocultar senha", que volta para password, sem enviar o formulário', async () => {
    const user = usuarioRapido()
    const entrar = vi.fn().mockResolvedValue(undefined)
    renderizar({ entrar })
    await colar(user, screen.getByLabelText('Senha'), 'segredo')

    await user.click(screen.getByRole('button', { name: 'Mostrar senha' }))

    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText('Senha')).toHaveValue('segredo')
    expect(screen.queryByRole('button', { name: 'Mostrar senha' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ocultar senha' }))

    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Mostrar senha' })).toBeInTheDocument()
    expect(entrar).not.toHaveBeenCalled()
  })

  describe('envio', () => {
    it('"Entrar" chama entrar(usuario, senha) uma vez, fica desabilitado durante o envio (cliques repetidos não reenviam) e, com sucesso, navega para "/"', async () => {
      const user = usuarioRapido()
      let concluir: () => void = () => {}
      const entrar = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            concluir = resolve
          }),
      )
      renderizar({ entrar })
      await preencher(user)

      await user.click(screen.getByRole('button', { name: 'Entrar' }))
      expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled()
      await user.click(screen.getByRole('button', { name: 'Entrar' }))

      expect(entrar).toHaveBeenCalledTimes(1)
      expect(entrar).toHaveBeenCalledWith('fulano', 'segredo')

      concluir()
      expect(await screen.findByRole('heading', { name: 'Página inicial' })).toBeInTheDocument()
    })

    it('Enter no campo de senha envia o formulário', async () => {
      const user = usuarioRapido()
      const entrar = vi.fn().mockResolvedValue(undefined)
      renderizar({ entrar })
      await preencher(user)

      await user.keyboard('{Enter}')

      expect(entrar).toHaveBeenCalledWith('fulano', 'segredo')
    })
  })

  describe('erros', () => {
    it('exibe a mensagem de erro da sessão como alerta junto ao formulário; sem erro, não há alerta', () => {
      const { unmount } = renderizar({ erro: 'Usuário ou senha inválidos.' })
      expect(screen.getByRole('alert')).toHaveTextContent('Usuário ou senha inválidos.')
      unmount()

      renderizar({ erro: null })
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('com credenciais inválidas mostra a mensagem da API, permanece no login, mantém o usuário digitado e reabilita o botão', async () => {
      const user = usuarioRapido()
      renderizarComErro(vi.fn().mockRejectedValue(new ApiError(401, 'Usuário ou senha inválidos.')))
      await preencher(user, 'fulano', 'errada')

      await user.click(screen.getByRole('button', { name: 'Entrar' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Usuário ou senha inválidos.')
      expect(screen.getByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Página inicial' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled()
      expect(screen.getByLabelText('Usuário')).toHaveValue('fulano')
    })
  })
})
