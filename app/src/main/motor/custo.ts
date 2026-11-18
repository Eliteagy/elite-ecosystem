/** Defesa 3: alarme de custo. Medido a 15-11: normal ~US$0,008-0,018; a 1.a chamada do dia custou US$0,87. */
export const LIMITE_CUSTO_USD = 0.1

export function alarmeCusto(custoUsd: number | null): boolean {
  return custoUsd !== null && custoUsd > LIMITE_CUSTO_USD
}
