// Asaas (gateway de pagamento). Segredos em Supabase → Edge Functions → Secrets:
//   ASAAS_API_KEY        chave da API (sandbox ou produção)
//   ASAAS_ENV            "producao" para cobrar de verdade; qualquer outro valor usa o sandbox (testes, sem dinheiro)
//   ASAAS_WEBHOOK_TOKEN  token que o Asaas envia no cabeçalho asaas-access-token dos avisos
// Nenhum desses valores vai para o navegador. Dados de cartão nunca passam pela RDS: o cliente paga na fatura do Asaas.

export interface AsaasConfig { apiKey: string; baseUrl: string; production: boolean }

export function asaasConfig(): AsaasConfig | null {
  const apiKey = Deno.env.get('ASAAS_API_KEY')?.trim() ?? ''
  if (!apiKey) return null
  const production = Deno.env.get('ASAAS_ENV')?.trim().toLowerCase() === 'producao'
  return { apiKey, production, baseUrl: production ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3' }
}

export async function asaas<T>(config: AsaasConfig, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${config.baseUrl}${path}`, {
    method,
    headers: { access_token: config.apiKey, 'Content-Type': 'application/json', 'User-Agent': 'rds-imoveis' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) {
    const errors = Array.isArray(data.errors) ? data.errors as Array<{ description?: string }> : []
    throw Object.assign(new Error(errors.map((item) => item.description).filter(Boolean).join(' ') || `Asaas ${response.status}`), { status: response.status })
  }
  return data as T
}

/** CPF (11) ou CNPJ (14 dígitos) com dígitos verificadores válidos. */
export function validDocument(digits: string): boolean {
  if (!/^\d{11}$|^\d{14}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false
  const calc = (base: string, weights: number[]) => {
    const sum = weights.reduce((total, weight, index) => total + Number(base[index]) * weight, 0)
    const rest = sum % 11
    return rest < 2 ? 0 : 11 - rest
  }
  if (digits.length === 11) {
    const d1 = calc(digits, [10, 9, 8, 7, 6, 5, 4, 3, 2])
    const d2 = calc(digits, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
    return d1 === Number(digits[9]) && d2 === Number(digits[10])
  }
  const d1 = calc(digits, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const d2 = calc(digits, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return d1 === Number(digits[12]) && d2 === Number(digits[13])
}

/** Data de hoje em Brasília (AAAA-MM-DD), para o vencimento da primeira mensalidade. */
export function todayInBrazil(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}
