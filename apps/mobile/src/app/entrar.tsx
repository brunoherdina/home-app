import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { loginSchema, type Login } from '@casa/contracts'
import { router } from 'expo-router'
import { useForm } from 'react-hook-form'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { CampoDeTexto } from '../componentes/CampoDeTexto'
import { Aviso } from '../design-system/componentes/Aviso'
import { Botao } from '../design-system/componentes/Botao'
import { Icone } from '../design-system/componentes/Icone'
import { Tela } from '../design-system/componentes/Tela'
import { cores, espacos, pesos, raios, sombras, textos } from '../design-system/tokens'
import { chaveDaSessao, entra } from '../lib/api/auth'
import { conviteRecebido } from '../lib/conviteRecebido'
import { mensagemDoErro } from '../lib/erros'

/**
 * Os campos como o formulário os guarda — antes das transformações do schema
 * (o `trim`/`toLowerCase` do e-mail). O resolver entrega a versão já
 * normalizada ao `handleSubmit`, que é a que viaja para a API.
 */
type Formulario = { email: string; senha: string }

/**
 * A porta da casa: entrar ou criar conta.
 *
 * As duas ações ficam na mesma tela porque a Fase 0 tem orçamento de um minuto
 * e um menu "criar ou entrar" antes do formulário gasta um toque para não
 * decidir nada — quem chega aqui já sabe qual dos dois é.
 *
 * Entrar é o botão principal e Criar conta o secundário. A entrada da criança
 * é um cartão próprio, com ícone, embaixo dos dois: entre três botões do mesmo
 * peso ela sumia, e a criança precisa achar sozinha.
 */
export default function Entrar() {
  const cache = useQueryClient()

  const { control, handleSubmit, formState, getValues } = useForm<Formulario, unknown, Login>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', senha: '' },
    // Reprovar enquanto a pessoa digita o e-mail é ruído; ao sair do campo, não.
    mode: 'onBlur',
  })

  const login = useMutation({
    mutationFn: entra,
    onSuccess: () => {
      // O boot não precisa restaurar o que acabou de nascer.
      cache.setQueryData(chaveDaSessao, true)
      // Volta ao boot em vez de saltar direto: quem entra pode já ter casa
      // (voltando ao app) ou não (criou a conta e desinstalou antes), e a
      // decisão de rota já existe num lugar só.
      router.replace('/')
    },
  })

  return (
    <Tela
      titulo="Nosso Canto"
      legenda="Que bom te ver de novo. Entre para voltar para a sua casa."
      rodape={
        <>
          <Botao
            titulo="Entrar"
            aoTocar={handleSubmit((dados) => login.mutate(dados))}
            ocupado={login.isPending}
          />
          <Botao
            titulo="Criar conta"
            variante="suave"
            aoTocar={() => router.push('/criar-conta')}
            desabilitado={login.isPending}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sou criança da casa. Entrar com o código de um adulto"
            accessibilityState={{ disabled: login.isPending }}
            disabled={login.isPending}
            onPress={() => router.push('/entrar-crianca')}
            style={({ pressed }) => [estilos.crianca, pressed && estilos.pressionado]}
          >
            <View style={estilos.iconeDaCrianca}>
              <Icone nome="happy-outline" tamanho={28} cor="amber" />
            </View>
            <View style={estilos.textosDaCrianca}>
              <Text style={estilos.tituloDaCrianca}>Sou criança da casa</Text>
              <Text style={estilos.legendaDaCrianca}>Entre com o código que um adulto mostra</Text>
            </View>
            <Icone nome="chevron-forward" tamanho={20} cor="principal" />
          </Pressable>
        </>
      }
    >
      {login.isError ? <Aviso mensagem={mensagemDoErro(login.error)} /> : null}
      {/* Chegou por um link de convite (story 13b): o código espera o login ou o cadastro. */}
      {conviteRecebido.le() ? (
        <Aviso
          tom="nota"
          mensagem="Alguém te chamou para a casa! Entre ou crie sua conta e depois confirme a entrada."
        />
      ) : null}

      <CampoDeTexto
        control={control}
        name="email"
        rotulo="E-mail"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        placeholder="voce@exemplo.com"
      />

      <CampoDeTexto
        control={control}
        name="senha"
        rotulo="Senha"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        // Envia direto do teclado: o botão fica no rodapé e o teclado o cobre.
        returnKeyType="go"
        onSubmitEditing={handleSubmit((dados) => login.mutate(dados))}
      />

      <Botao
        titulo="Esqueci minha senha"
        variante="texto"
        // Leva o e-mail já digitado: quem esqueceu a senha não precisa
        // digitar o e-mail duas vezes.
        aoTocar={() =>
          router.push({ pathname: '/esqueci-senha', params: { email: getValues('email') } })
        }
        desabilitado={login.isPending}
      />

      {formState.isSubmitted && !formState.isValid ? (
        <Aviso tom="nota" mensagem="Confira os campos marcados acima." />
      ) : null}
    </Tela>
  )
}

const estilos = StyleSheet.create({
  crianca: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacos.md,
    marginTop: espacos.sm,
    padding: espacos.md,
    borderRadius: raios.md,
    backgroundColor: cores.superficie,
    ...sombras.cartao,
  },
  pressionado: { opacity: 0.85 },
  iconeDaCrianca: {
    width: 48,
    height: 48,
    borderRadius: raios.pilula,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.amberClaro,
  },
  textosDaCrianca: { flex: 1 },
  tituloDaCrianca: { ...textos.corpo, ...pesos.medio, color: cores.tinta },
  legendaDaCrianca: { ...textos.legenda, color: cores.cinza },
})
