/**
 * Interpretação de comandos de voz do cadastro de imóvel (versão gratuita, sem IA).
 * A pessoa fala o nome do campo e o valor: "preço de venda 1 milhão e 200 mil".
 * Este módulo só transforma texto em alterações; quem aplica e destaca é src/components/VoiceFill.tsx.
 */

export type VoiceFieldKind = 'text' | 'money' | 'number' | 'integer' | 'zip' | 'boolean' | 'choice' | 'member' | 'features'

export interface VoiceField {
  key: string
  /** Rótulo exatamente como aparece no formulário (usado para achar e destacar o campo). */
  label: string
  kind: VoiceFieldKind
  aliases: string[]
}

export interface VoiceContext {
  propertyTypes: string[]
  statuses: Array<{ value: string; label: string }>
  captors: Array<{ id: string; name: string }>
  brokers: Array<{ id: string; name: string }>
  featureOptions: string[]
  currentFeatures: string[]
}

export type VoiceResult =
  | { ok: true; field: VoiceField; patch: Record<string, unknown>; display: string }
  | { ok: false; field?: VoiceField; heard: string; message: string }

export type VoiceAction = { action: 'undo' } | { action: 'stop' } | { action: 'commands'; results: VoiceResult[] } | { action: 'none'; heard: string }

export const voiceFields: VoiceField[] = [
  // 01 Identificação
  { key: 'title', label: 'Título do imóvel', kind: 'text', aliases: ['título do imóvel', 'titulo do imovel', 'título do anúncio', 'título', 'nome do imóvel'] },
  { key: 'type', label: 'Tipo de imóvel', kind: 'choice', aliases: ['tipo de imóvel', 'tipo do imóvel', 'tipo'] },
  { key: 'purpose', label: 'Finalidade', kind: 'choice', aliases: ['finalidade'] },
  { key: 'status', label: 'Status', kind: 'choice', aliases: ['status do imóvel', 'status', 'situação'] },
  { key: 'captor_id', label: 'Captador', kind: 'member', aliases: ['captador', 'captadora'] },
  { key: 'broker_id', label: 'Corretor de atendimento', kind: 'member', aliases: ['corretor de atendimento', 'corretora de atendimento', 'corretor', 'corretora'] },
  { key: 'featured', label: 'Destacar na página inicial', kind: 'boolean', aliases: ['destacar na página inicial', 'destaque na página inicial', 'página inicial'] },
  { key: 'exclusive', label: 'Exclusividade', kind: 'boolean', aliases: ['exclusividade', 'exclusivo'] },
  // 02 Localização
  { key: 'zip_code', label: 'CEP', kind: 'zip', aliases: ['cep'] },
  { key: 'state', label: 'Estado', kind: 'text', aliases: ['estado'] },
  { key: 'city', label: 'Cidade', kind: 'text', aliases: ['cidade'] },
  { key: 'neighborhood', label: 'Região / bairro', kind: 'text', aliases: ['região', 'bairro'] },
  { key: 'address', label: 'Endereço', kind: 'text', aliases: ['endereço', 'logradouro'] },
  { key: 'number', label: 'Número', kind: 'text', aliases: ['número do endereço', 'número'] },
  { key: 'complement', label: 'Complemento', kind: 'text', aliases: ['complemento'] },
  // 03 Valores
  { key: 'sale_price', label: 'Preço de venda (R$)', kind: 'money', aliases: ['preço de venda', 'preço da venda', 'valor de venda', 'valor da venda'] },
  { key: 'rent_price', label: 'Preço de aluguel mensal (R$)', kind: 'money', aliases: ['preço de aluguel mensal', 'preço do aluguel', 'preço de aluguel', 'valor do aluguel', 'valor de aluguel', 'aluguel mensal'] },
  { key: 'condo_fee', label: 'Condomínio mensal (R$)', kind: 'money', aliases: ['condomínio mensal', 'taxa de condomínio', 'valor do condomínio', 'condomínio'] },
  { key: 'tax_frequency', label: 'Frequência do IPTU', kind: 'choice', aliases: ['frequência do iptu', 'frequência de iptu'] },
  { key: 'property_tax', label: 'IPTU (R$)', kind: 'money', aliases: ['valor do iptu', 'iptu'] },
  // 04 Características básicas
  { key: 'total_area', label: 'Área total (m²)', kind: 'number', aliases: ['área total'] },
  { key: 'private_area', label: 'Área privativa (m²)', kind: 'number', aliases: ['área privativa', 'área útil'] },
  { key: 'bedrooms', label: 'Quantidade de dormitórios', kind: 'integer', aliases: ['quantidade de dormitórios', 'dormitórios', 'dormitório', 'quartos', 'quarto'] },
  { key: 'suites', label: 'Suítes', kind: 'integer', aliases: ['suítes', 'suíte'] },
  { key: 'bathrooms', label: 'Banheiros', kind: 'integer', aliases: ['banheiros', 'banheiro'] },
  { key: 'parking_spaces', label: 'Vagas', kind: 'integer', aliases: ['vagas de garagem', 'vaga de garagem', 'vagas', 'vaga'] },
  { key: 'floor', label: 'Andar', kind: 'integer', aliases: ['andar'] },
  { key: 'construction_year', label: 'Ano de construção', kind: 'integer', aliases: ['ano de construção'] },
  { key: 'financing', label: 'Aceita financiamento', kind: 'boolean', aliases: ['aceita financiamento', 'financiamento'] },
  { key: 'trade', label: 'Aceita permuta', kind: 'boolean', aliases: ['aceita permuta', 'permuta'] },
  { key: 'features', label: 'Diferenciais', kind: 'features', aliases: ['diferenciais', 'diferencial'] },
]

/** Campos de texto livre: tudo o que vem depois do nome do campo é o valor (não procura outros campos dentro). */
const freeTextKeys = new Set(['title'])

export function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9$,./\s-]/g, ' ').replace(/\s+/g, ' ').trim()
}

const aliasIndex = voiceFields
  .flatMap((field) => field.aliases.map((alias) => ({ field, alias: normalize(alias) })))
  .sort((a, b) => b.alias.length - a.alias.length)

/** Palavras de ligação entre o nome do campo e o valor ("seja", "vai ser", "é"...). */
const connectorPattern = /^(?:(?:vai|vao|deve|devem|precisa)\s+ser|sera|seja|sao|e|eh|fica|ficar|igual\s+a|igual|de|do|da|para|pra|:|-|=|como)\s+/
const leadingFiller = /^(?:(?:eu\s+)?(?:quero|queria|gostaria)\s+(?:que\s+)?|coloca(?:r)?\s+|coloque\s+|preenche(?:r)?\s+|preencha\s+|define\s+|defina\s+|o\s+valor\s+d[oa]\s+|o\s+|a\s+|os\s+|as\s+)+/

function cleanValue(raw: string): string {
  let value = raw.trim().replace(/^[,.:;-]+/, '').trim()
  for (let i = 0; i < 4; i++) {
    const next = value.replace(connectorPattern, '').replace(/^(?:o|a|os|as)\s+/, '')
    if (next === value) break
    value = next
  }
  return value.replace(/[,.;\s]+$/, '').trim()
}

/** Valor com acentos/maiúsculas como falado, para campos de texto. */
function originalSlice(original: string, normalizedStart: number): string {
  // normalize() preserva o número de palavras: recorta o texto original pelo número de palavras.
  const wordsBefore = normalize(original).slice(0, normalizedStart).split(' ').filter(Boolean).length
  return original.trim().split(/\s+/).slice(wordsBefore).join(' ')
}

const units: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
}
const scales: Record<string, number> = { mil: 1_000, milhao: 1_000_000, milhoes: 1_000_000, bilhao: 1_000_000_000, bilhoes: 1_000_000_000 }
const ignoredWords = new Set(['r$', 'r', '$', 'reais', 'real', 'e', 'metros', 'metro', 'm2', 'm²', 'quadrados', 'quadrado', 'm', 'por', 'mes', 'mensal', 'mensais', 'ano', 'anual', 'anuais', 'cerca', 'de', 'aproximadamente'])

function digitToken(token: string): number | null {
  const cleaned = token.replace(/^r\$/, '').replace(/[^0-9.,]/g, '')
  if (!/\d/.test(cleaned)) return null
  // 1.200.000 / 1.100 → milhar; 3,5 → decimal; 1.200.000,50 → ambos
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) return Number(cleaned.replace(/\./g, '').replace(',', '.'))
  if (/^\d+,\d+$/.test(cleaned)) return Number(cleaned.replace(',', '.'))
  if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) return Number(cleaned.replace(/,/g, ''))
  const value = Number(cleaned.replace(/,/g, ''))
  return Number.isFinite(value) ? value : null
}

/** "1 milhão e 200 mil" → 1200000; "três mil e quinhentos" → 3500; "1.100" → 1100; "noventa e cinco" → 95. */
export function parseSpokenNumber(text: string): number | null {
  const tokens = normalize(text).replace(/(\d)\s*k\b/g, '$1 mil').split(' ').filter(Boolean)
  let total = 0
  let current = 0
  let found = false
  for (const token of tokens) {
    const digits = digitToken(token)
    if (digits != null) { current += digits; found = true; continue }
    if (token in units) { current += units[token]; found = true; continue }
    if (token in scales) {
      total += (current || 1) * scales[token]
      current = 0
      found = true
      continue
    }
    if (ignoredWords.has(token)) continue
    if (found) break
  }
  if (!found) return null
  return total + current
}

const digitWords: Record<string, string> = { zero: '0', um: '1', uma: '1', dois: '2', duas: '2', tres: '3', quatro: '4', cinco: '5', seis: '6', meia: '6', sete: '7', oito: '8', nove: '9' }

/** CEP falado dígito a dígito ou em blocos: "sete zero seis seis três zero zero zero" / "70673 000". */
export function parseZip(text: string): string | null {
  const digits = normalize(text).split(' ').map((token) => digitWords[token] ?? token.replace(/\D/g, '')).join('')
  if (digits.length !== 8) return null
  return `${digits.slice(0, 5)}-${digits.slice(5)}`
}

function parseBoolean(text: string): boolean {
  const value = normalize(text)
  return !/\b(nao|negativo|desmarca|desmarcar|desativa|desativar|sem|tira|tirar|remove|remover|falso)\b/.test(value)
}

function similarity(a: string, b: string): number {
  if (a === b) return 1
  if (!a || !b) return 0
  if (b.startsWith(a) || a.startsWith(b)) return 0.9
  if (b.includes(a) || a.includes(b)) return 0.8
  const wordsA = a.split(' ')
  const wordsB = b.split(' ')
  const shared = wordsA.filter((word) => word.length > 2 && wordsB.includes(word)).length
  return shared ? 0.5 + 0.2 * shared / Math.max(wordsA.length, wordsB.length) : 0
}

function bestMatch<T>(heard: string, options: T[], label: (option: T) => string, minimum = 0.5): T | null {
  const value = normalize(heard)
  let best: { option: T; score: number } | null = null
  for (const option of options) {
    const score = similarity(value, normalize(label(option)))
    if (score > (best?.score ?? 0)) best = { option, score }
  }
  return best && best.score >= minimum ? best.option : null
}

const currency = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 })

function resolve(field: VoiceField, rawValue: string, context: VoiceContext): VoiceResult {
  const value = cleanValue(rawValue)
  const heard = `${field.label}: ${value || '(vazio)'}`
  if (!value && field.kind !== 'boolean') return { ok: false, field, heard, message: `Não ouvi o valor de “${field.label}”.` }
  switch (field.kind) {
    case 'text': {
      const text = value.charAt(0).toUpperCase() + value.slice(1)
      return { ok: true, field, patch: { [field.key]: text }, display: text }
    }
    case 'money': {
      const number = parseSpokenNumber(value)
      if (number == null) return { ok: false, field, heard, message: `Não entendi o valor de “${field.label}”.` }
      const patch: Record<string, unknown> = { [field.key]: number }
      let display = currency(number)
      if (field.key === 'property_tax') {
        const normalized = normalize(value)
        if (/\b(por ano|anual|ao ano|anuais)\b/.test(normalized)) { patch.tax_frequency = 'ANUAL'; display += ' · anual' }
        else if (/\b(por mes|mensal|ao mes|mensais)\b/.test(normalized)) { patch.tax_frequency = 'MENSAL'; display += ' · mensal' }
      }
      return { ok: true, field, patch, display }
    }
    case 'number':
    case 'integer': {
      const number = parseSpokenNumber(value)
      if (number == null) return { ok: false, field, heard, message: `Não entendi o número de “${field.label}”.` }
      const final = field.kind === 'integer' ? Math.round(number) : number
      return { ok: true, field, patch: { [field.key]: final }, display: field.kind === 'number' ? `${final.toLocaleString('pt-BR')} m²` : String(final) }
    }
    case 'zip': {
      const zip = parseZip(value)
      if (!zip) return { ok: false, field, heard, message: 'O CEP precisa ter 8 números. Fale de novo, número por número.' }
      return { ok: true, field, patch: { zip_code: zip }, display: zip }
    }
    case 'boolean': {
      const checked = parseBoolean(value)
      return { ok: true, field, patch: { [field.key]: checked }, display: checked ? 'Sim' : 'Não' }
    }
    case 'choice': {
      if (field.key === 'type') {
        const match = bestMatch(value, context.propertyTypes, (type) => type)
        return match ? { ok: true, field, patch: { type: match }, display: match } : { ok: false, field, heard, message: `Tipo “${value}” não existe. Opções: ${context.propertyTypes.join(', ')}.` }
      }
      if (field.key === 'status') {
        const match = bestMatch(value, context.statuses, (status) => status.label)
        return match ? { ok: true, field, patch: { status: match.value }, display: match.label } : { ok: false, field, heard, message: `Status “${value}” não existe. Opções: ${context.statuses.map((status) => status.label).join(', ')}.` }
      }
      if (field.key === 'purpose') {
        const normalized = normalize(value)
        const both = /\b(ambos|os dois|venda e aluguel|aluguel e venda|as duas)\b/.test(normalized)
        const purpose = both ? 'AMBOS' : /\b(alug|locacao)/.test(normalized) ? 'ALUGUEL' : /\bvend/.test(normalized) ? 'VENDA' : null
        const labels: Record<string, string> = { VENDA: 'Venda', ALUGUEL: 'Aluguel', AMBOS: 'Venda e aluguel' }
        return purpose ? { ok: true, field, patch: { purpose }, display: labels[purpose] } : { ok: false, field, heard, message: 'Finalidade: diga venda, aluguel ou venda e aluguel.' }
      }
      if (field.key === 'tax_frequency') {
        const normalized = normalize(value)
        const frequency = /\b(anual|ano|por ano)\b/.test(normalized) ? 'ANUAL' : /\b(mensal|mes|por mes)\b/.test(normalized) ? 'MENSAL' : null
        return frequency ? { ok: true, field, patch: { tax_frequency: frequency }, display: frequency === 'ANUAL' ? 'Anual' : 'Mensal' } : { ok: false, field, heard, message: 'Frequência do IPTU: diga mensal ou anual.' }
      }
      return { ok: false, field, heard, message: 'Campo não suportado.' }
    }
    case 'member': {
      const members = field.key === 'captor_id' ? context.captors : context.brokers
      if (/^(ninguem|nenhum|nenhuma|nao atribuido|sem)$/.test(normalize(value))) return { ok: true, field, patch: { [field.key]: null }, display: 'Não atribuído' }
      const match = bestMatch(value, members, (member) => member.name)
      return match ? { ok: true, field, patch: { [field.key]: match.id }, display: match.name } : { ok: false, field, heard, message: `Não encontrei “${value}” na equipe de ${field.key === 'captor_id' ? 'captadores' : 'corretores'}.` }
    }
    case 'features': {
      const remove = /^(?:tirar|tira|remover|remove|desmarcar|desmarca|sem)\b/.test(normalize(value))
      const spoken = normalize(value).replace(/^(?:tirar|tira|remover|remove|desmarcar|desmarca|sem|marcar|marca|adicionar|adiciona)\s+/, '')
      const parts = spoken.split(/\s*(?:,|\be\b|\btambem\b)\s*/).map((part) => part.trim()).filter(Boolean)
      const matched = [...new Set(parts.map((part) => bestMatch(part, context.featureOptions, (feature) => feature, 0.8)).filter((feature): feature is string => Boolean(feature)))]
      if (!matched.length) return { ok: false, field, heard, message: `Não reconheci diferenciais em “${value}”.` }
      const features = remove ? context.currentFeatures.filter((feature) => !matched.includes(feature)) : [...new Set([...context.currentFeatures, ...matched])]
      return { ok: true, field, patch: { features }, display: `${remove ? 'Removido' : 'Marcado'}: ${matched.join(', ')}` }
    }
  }
}

/**
 * Interpreta uma frase final do reconhecimento de voz. Uma frase pode ter vários campos:
 * "condomínio 1.100 IPTU 3.500 por ano" → dois comandos.
 */
export function interpretSpeech(transcript: string, context: VoiceContext): VoiceAction {
  const normalized = normalize(transcript)
  if (!normalized) return { action: 'none', heard: transcript }
  if (/^(desfazer|desfaz|corrigir|corrige|apagar ultimo|apaga o ultimo|volta|voltar)$/.test(normalized)) return { action: 'undo' }
  if (/^(parar|para|pare|desligar|desliga|encerrar|encerra|parar microfone|desligar microfone)$/.test(normalized)) return { action: 'stop' }

  const prefix = normalized.replace(leadingFiller, '')
  const offset = normalized.length - prefix.length
  // Texto livre (título): se a frase começa com ele, todo o resto é o valor.
  const freeText = aliasIndex.find(({ field, alias }) => freeTextKeys.has(field.key) && (prefix === alias || prefix.startsWith(`${alias} `)))
  if (freeText) {
    const value = originalSlice(transcript, offset + freeText.alias.length)
    return { action: 'commands', results: [resolve(freeText.field, value, context)] }
  }

  // Acha todas as ocorrências de nomes de campo (a mais longa vence quando se sobrepõem).
  const matches: Array<{ field: VoiceField; start: number; end: number }> = []
  const taken = new Array(normalized.length).fill(false)
  for (const { field, alias } of aliasIndex) {
    const pattern = new RegExp(`(?:^|\\s)(${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=\\s|$|[,.:])`, 'g')
    for (let match = pattern.exec(normalized); match; match = pattern.exec(normalized)) {
      const start = match.index + match[0].indexOf(match[1])
      const end = start + match[1].length
      if (taken.slice(start, end).some(Boolean)) continue
      matches.push({ field, start, end })
      for (let i = start; i < end; i++) taken[i] = true
    }
  }
  if (!matches.length) return { action: 'none', heard: transcript }
  matches.sort((a, b) => a.start - b.start)

  // "3 quartos 2 vagas 95 metros de área total": número antes do campo (só quando a frase começa com número).
  const numberFirst = parseSpokenNumber(normalized.slice(0, matches[0].start)) != null
    && matches.every((match) => ['integer', 'number', 'money'].includes(match.field.kind))
  if (numberFirst) {
    return {
      action: 'commands',
      results: matches.map((match, index) => resolve(match.field, normalized.slice(index ? matches[index - 1].end : 0, match.start), context)),
    }
  }

  const results: VoiceResult[] = []
  matches.forEach((match, index) => {
    const valueEnd = index + 1 < matches.length ? matches[index + 1].start : normalized.length
    const isText = match.field.kind === 'text'
    const raw = isText ? originalSlice(transcript, match.end).split(/\s+/).slice(0, normalized.slice(match.end, valueEnd).trim().split(' ').filter(Boolean).length).join(' ') : normalized.slice(match.end, valueEnd)
    const negated = match.field.kind === 'boolean' && /\bnao\s*$/.test(normalized.slice(Math.max(0, match.start - 8), match.start))
    results.push(resolve(match.field, negated ? 'não' : raw, context))
  })
  return { action: 'commands', results }
}
