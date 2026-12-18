import { useMutation, useQueryClient } from '@tanstack/react-query'
import { criarRecompensaSchema, PESO_MAXIMO, PESO_MINIMO } from '@casa/contracts'
import { router } from 'expo-router'
import { useState } from 'react'
import { leCusto, minutosPorExtenso, OPCOES_DE_MINUTOS } from '../../componentes/recompensas/rotulos'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Campo } from '../../design-system/componentes/Campo'
import { Chips } from '../../design-system/componentes/Chips'
import { Tela } from '../../design-system/componentes/Tela'
import { criaRecompensa, depoisDeMudarRecompensas } from '../../lib/api/recompensas'
import { mensagemDoErro } from '../../lib/erros'

const OPCOES = OPCOES_DE_MINUTOS.map((minutos) => ({ valor: String(minutos), rotulo: minutosPorExtenso(minutos) }))

type Erros = { titulo?: string; custo?: string }

/**
 * Nova recompensa (ADR-0022): um tempo numa atividade, com um preço em pontos.
 * Tela própria, aberta da aba Casa, para o teclado não cobrir o campo.
 */
export default function NovaRecompensa() {
  const cache = useQueryClient()
  const [titulo, setTitulo] = useState('')
  const [minutos, setMinutos] = useState('30')
  const [custo, setCusto] = useState('')
  const [erros, setErros] = useState<Erros>({})

  const cadastro = useMutation({
    mutationFn: criaRecompensa,
    onSuccess: async () => {
      await depoisDeMudarRecompensas(cache)
      router.back()
    },
  })

  function enviar() {
    const valorDoCusto = leCusto(custo)
    const dados = criarRecompensaSchema.safeParse({ titulo, minutos: Number(minutos), custo: valorDoCusto })
    if (!dados.success) {
      // Mensagens daqui, e não as do zod: os limites são do contrato, o texto
      // é o que a pessoa entende.
      setErros({
        titulo: titulo.trim().length === 0 ? 'Diga o que é, como "videogame".' : undefined,
        custo: valorDoCusto === null || valorDoCusto < 1 || valorDoCusto > 500 ? 'Um número de 1 a 500.' : undefined,
      })
      return
    }
    setErros({})
    cadastro.mutate(dados.data)
  }

  return (
    <Tela
      titulo="O que os pontos compram?"
      legenda="Um tempo numa atividade. A criança pede a troca e um adulto libera."
      rodape={
        <>
          <Botao titulo="Adicionar recompensa" aoTocar={enviar} ocupado={cadastro.isPending} />
          <Botao
            titulo="Cancelar"
            variante="texto"
            aoTocar={() => router.back()}
            desabilitado={cadastro.isPending}
          />
        </>
      }
    >
      {cadastro.isError ? <Aviso mensagem={mensagemDoErro(cadastro.error)} /> : null}
      <Campo
        rotulo="Atividade"
        value={titulo}
        onChangeText={setTitulo}
        placeholder="videogame"
        maxLength={40}
        erro={erros.titulo}
      />
      <Chips rotulo="Tempo" opcoes={OPCOES} valor={minutos} aoEscolher={setMinutos} />
      <Campo
        rotulo="Custa quantos pontos"
        value={custo}
        onChangeText={setCusto}
        keyboardType="number-pad"
        maxLength={3}
        placeholder="10"
        erro={erros.custo}
        dica={`Cada estrela de tarefa vale 1 ponto: uma tarefa vale de ${PESO_MINIMO} a ${PESO_MAXIMO}.`}
      />
    </Tela>
  )
}
