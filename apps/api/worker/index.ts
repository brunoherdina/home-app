import { afirmaContratoDeRls, pool, poolAuth } from '../src/db/pool.js'
import { criaCarteiro } from '../src/lembretes/carteiro.js'
import { rodaLembretes } from '../src/lembretes/rodada.js'

/**
 * Worker do Casa — hoje, os lembretes no celular (ADR-0043). Agregação de
 * incômodos e limpeza de jti entram aqui quando existirem.
 *
 * Obedece ao mesmo contrato da API: conecta como `casa_app` e `casa_auth`, sem
 * BYPASSRLS, e job que lê a casa de alguém injeta a identidade como qualquer
 * request (ADR-0002), em vez de escapar da RLS por ser "processo interno".
 *
 * Todo job precisa ser idempotente: o relógio repete, e dois workers podem
 * coexistir na troca de versão do deploy.
 */
const log = {
  info: (texto: string) => console.log(`worker: ${texto}`),
  error: (texto: string) => console.error(`worker: ${texto}`),
}
const carteiro = criaCarteiro({ fetch, log })

const jobs = [
  { nome: 'lembretes', aCadaMs: 60_000, executa: () => rodaLembretes({ poolAuth, carteiro, log }) },
]

async function main() {
  await afirmaContratoDeRls(pool, 'casa_app')
  await afirmaContratoDeRls(poolAuth, 'casa_auth')

  const relogios = jobs.map(({ nome, aCadaMs, executa }) => {
    let rodando = false
    const roda = async () => {
      // Rodada que demorou mais que o intervalo não encavala com a próxima.
      if (rodando) return
      rodando = true
      try {
        await executa()
      } catch (erro) {
        // Job que falha não derruba o worker: o próximo minuto tenta de novo.
        log.error(`${nome} falhou: ${erro instanceof Error ? erro.message : String(erro)}`)
      } finally {
        rodando = false
      }
    }
    void roda()
    return setInterval(() => void roda(), aCadaMs)
  })
  log.info(`no ar com ${jobs.map((job) => job.nome).join(', ')}`)

  const encerra = async () => {
    relogios.forEach(clearInterval)
    await Promise.all([pool.end(), poolAuth.end()])
    process.exit(0)
  }
  process.once('SIGINT', () => void encerra())
  process.once('SIGTERM', () => void encerra())
}

main().catch((erro) => {
  console.error(erro)
  process.exit(1)
})
