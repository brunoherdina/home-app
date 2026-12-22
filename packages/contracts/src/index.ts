// Imports internos SEM extensão, de propósito: o Metro (app Expo) não resolve
// './x.js' de volta para `x.ts`, e o tsx (API) aceita os dois — sem extensão os
// dois consumidores enxergam os mesmos arquivos.
export * from './auth'
export * from './casa'
export * from './comum'
export * from './compra'
export * from './conclusao'
export * from './convite'
export * from './crianca'
export * from './exclusao'
export * from './legal'
export * from './morador'
export * from './pedido'
export * from './preferencia'
export * from './problema'
export * from './recompensa'
export * from './saude'
export * from './tarefa'
