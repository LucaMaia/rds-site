/**
 * Interpretação de comandos de voz do cadastro de imóvel (versão gratuita, sem IA).
 * A pessoa fala (opcionalmente) a seção, o campo e o valor:
 *   "em valores, no campo preço de venda, 1.500.000"
 *   "características básicas, campo andar, coloca o número 1"
 *   "preço de venda 1 milhão e 200 mil"
 * Este módulo só transforma texto em alterações; quem aplica e destaca é src/components/VoiceFill.tsx.
 * Campos de marcar (caixinhas), fotos, vídeos, links e portais ficam de fora: são preenchidos à mão.
 */

export type VoiceFieldKind = 'text' | 'longtext' | 'money' | 'number' | 'integer' | 'zip' | 'phone' | 'choice' | 'member'

export type VoiceSection = 'identificacao' | 'localizacao' | 'valores' | 'caracteristicas' | 'proprietario' | 'social' | 'intima' | 'descricao'

export interface VoiceField {
  key: string
  /** Rótulo exatamente como aparece no formulário (usado para achar e destacar o campo). */
  label: string
  kind: VoiceFieldKind
  section: VoiceSection
  aliases: string[]
  /** Nomes genéricos ("número", "tipo") só valem no começo da frase ou depois de "campo", para não confundir. */
  startOnly?: string[]
}

export interface VoiceContext {
  propertyTypes: string[]
  statuses: Array<{ value: string; label: string }>
  captors: Array<{ id: string; name: string }>
  brokers: Array<{ id: string; name: string }>
}

export type VoiceResult =
  | { ok: true; field: VoiceField; patch: Record<string, unknown>; display: string }
  | { ok: false; field?: VoiceField; heard: string; message: string }

export type VoiceAction =
  | { action: 'undo' }
  | { action: 'stop' }
  | { action: 'end-dictation' }
  | { action: 'commands'; results: VoiceResult[] }
  | { action: 'none'; heard: string }

export const voiceSections: Array<{ id: VoiceSection; name: string; aliases: string[] }> = [
  { id: 'identificacao', name: 'Identificação', aliases: ['identificação', 'identificacao'] },
  { id: 'localizacao', name: 'Localização', aliases: ['localização', 'localizacao'] },
  { id: 'valores', name: 'Valores', aliases: ['valores'] },
  { id: 'caracteristicas', name: 'Características básicas', aliases: ['características básicas', 'caracteristicas basicas', 'características'] },
  { id: 'proprietario', name: 'Dados do proprietário', aliases: ['dados do proprietário', 'dados do proprietario'] },
  { id: 'social', name: 'Salas e área social', aliases: ['salas e área social', 'área social'] },
  { id: 'intima', name: 'Área íntima', aliases: ['área íntima', 'area intima'] },
  { id: 'descricao', name: 'Descrição', aliases: ['seção de descrição', 'seção descrição'] },
]

export const voiceFields: VoiceField[] = [
  // 01 Identificação
  { key: 'title', label: 'Título do imóvel', kind: 'text', section: 'identificacao', aliases: ['título do imóvel', 'título do anúncio', 'título'] },
  { key: 'type', label: 'Tipo de imóvel', kind: 'choice', section: 'identificacao', aliases: ['tipo de imóvel', 'tipo do imóvel'], startOnly: ['tipo'] },
  { key: 'purpose', label: 'Finalidade', kind: 'choice', section: 'identificacao', aliases: ['finalidade'] },
  { key: 'status', label: 'Status', kind: 'choice', section: 'identificacao', aliases: ['status do imóvel', 'status'], startOnly: ['situação'] },
  { key: 'captor_id', label: 'Captador', kind: 'member', section: 'identificacao', aliases: ['captador', 'captadora'] },
  { key: 'broker_id', label: 'Corretor de atendimento', kind: 'member', section: 'identificacao', aliases: ['corretor de atendimento', 'corretora de atendimento', 'corretor', 'corretora'] },
  // 02 Localização
  { key: 'zip_code', label: 'CEP', kind: 'zip', section: 'localizacao', aliases: ['cep'] },
  { key: 'state', label: 'Estado', kind: 'text', section: 'localizacao', aliases: [], startOnly: ['estado'] },
  { key: 'city', label: 'Cidade', kind: 'text', section: 'localizacao', aliases: ['cidade'] },
  { key: 'neighborhood', label: 'Região / bairro', kind: 'text', section: 'localizacao', aliases: ['bairro', 'região / bairro'], startOnly: ['região'] },
  { key: 'address', label: 'Endereço', kind: 'text', section: 'localizacao', aliases: ['endereço', 'logradouro'] },
  { key: 'number', label: 'Número', kind: 'text', section: 'localizacao', aliases: ['número do endereço', 'número do imóvel'], startOnly: ['número'] },
  { key: 'complement', label: 'Complemento', kind: 'text', section: 'localizacao', aliases: ['complemento'] },
  // 03 Valores
  { key: 'sale_price', label: 'Preço de venda (R$)', kind: 'money', section: 'valores', aliases: ['preço de venda', 'preço da venda', 'preço de vendas', 'valor de venda', 'valor da venda', 'preço venda'] },
  { key: 'rent_price', label: 'Preço de aluguel mensal (R$)', kind: 'money', section: 'valores', aliases: ['preço de aluguel mensal', 'preço do aluguel mensal', 'preço do aluguel', 'preço de aluguel', 'valor do aluguel', 'valor de aluguel', 'aluguel mensal'], startOnly: ['aluguel'] },
  { key: 'condo_fee', label: 'Condomínio mensal (R$)', kind: 'money', section: 'valores', aliases: ['condomínio mensal', 'taxa de condomínio', 'valor do condomínio', 'condomínio'] },
  { key: 'tax_frequency', label: 'Frequência do IPTU', kind: 'choice', section: 'valores', aliases: ['frequência do iptu', 'frequência de iptu'] },
  { key: 'property_tax', label: 'IPTU (R$)', kind: 'money', section: 'valores', aliases: ['valor do iptu', 'iptu'] },
  // 04 Características básicas
  { key: 'total_area', label: 'Área total (m²)', kind: 'number', section: 'caracteristicas', aliases: ['área total'] },
  { key: 'private_area', label: 'Área privativa (m²)', kind: 'number', section: 'caracteristicas', aliases: ['área privativa', 'área útil'] },
  { key: 'suites', label: 'Suítes', kind: 'integer', section: 'caracteristicas', aliases: ['suítes', 'suíte'] },
  { key: 'bathrooms', label: 'Banheiros', kind: 'integer', section: 'caracteristicas', aliases: ['banheiros', 'banheiro'] },
  { key: 'parking_spaces', label: 'Vagas', kind: 'integer', section: 'caracteristicas', aliases: ['vagas de garagem', 'vaga de garagem', 'vagas', 'vaga'] },
  { key: 'floor', label: 'Andar', kind: 'integer', section: 'caracteristicas', aliases: ['andar'] },
  { key: 'construction_year', label: 'Ano de construção', kind: 'integer', section: 'caracteristicas', aliases: ['ano de construção'] },
  // 05 Dados do proprietário
  { key: 'owner_name', label: 'Nome do proprietário', kind: 'text', section: 'proprietario', aliases: ['nome do proprietário', 'nome da proprietária', 'nome do dono'], startOnly: ['nome', 'proprietário', 'proprietária'] },
  { key: 'owner_phone', label: 'Telefone do proprietário', kind: 'phone', section: 'proprietario', aliases: ['telefone do proprietário', 'telefone da proprietária', 'celular do proprietário', 'whatsapp do proprietário', 'telefone do dono'], startOnly: ['telefone', 'celular', 'whatsapp'] },
  // 09 Salas e área social
  { key: 'living_rooms', label: 'Quantidade de salas', kind: 'integer', section: 'social', aliases: ['quantidade de salas', 'número de salas', 'salas', 'sala'] },
  // 10 Área íntima
  { key: 'bedrooms', label: 'Quantidade de dormitórios', kind: 'integer', section: 'intima', aliases: ['quantidade de dormitórios', 'número de dormitórios', 'dormitórios', 'dormitório', 'quantidade de quartos', 'quartos', 'quarto'] },
  // 13 Descrição
  { key: 'description', label: 'Descrição completa', kind: 'longtext', section: 'descricao', aliases: ['descrição completa', 'descrição do imóvel'], startOnly: ['descrição'] },
]

export function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9$,./\s-]/g, ' ').replace(/\s+/g, ' ').trim()
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

type AliasEntry = { field: VoiceField; alias: string; startOnly: boolean }
const aliasIndex: AliasEntry[] = voiceFields
  .flatMap((field) => [
    ...field.aliases.map((alias) => ({ field, alias: normalize(alias), startOnly: false })),
    ...(field.startOnly ?? []).map((alias) => ({ field, alias: normalize(alias), startOnly: true })),
  ])
  .sort((a, b) => b.alias.length - a.alias.length)

const sectionIndex = voiceSections
  .flatMap((section) => section.aliases.map((alias) => ({ section, alias: normalize(alias) })))
  .sort((a, b) => b.alias.length - a.alias.length)

/** Palavras antes do comando ("eu quero que", "coloca", "no campo"...). */
const fillerPattern = /^(?:(?:eu\s+)?(?:quero|queria|gostaria)\s+(?:que\s+)?|(?:por\s+favor|agora|entao|ok|tambem)\s+|(?:coloca|coloque|colocar|preenche|preencha|preencher|define|defina|bota|poe|escreve|escreva|escrever|digita|digite)\s+|(?:em|no|na|nos|nas|dentro\s+de|dentro\s+da|dentro\s+do|dentro\s+dos|para|pra|o|a|os|as|e)\s+|[,.:;-]+\s*)+/
const campoPattern = /^(?:(?:no|o|ao|do|um|seu)\s+)?campos?\s+(?:de\s+|do\s+|da\s+)?/

/** Palavras entre o campo e o valor ("seja", "vai ser", "coloca o número"...). */
const valueFillerPattern = /^(?:(?:vai|vao|deve|devem|precisa|tem\s+que|tem\s+de)\s+ser\s+|sera\s+|seja\s+|sao\s+|e\s+|eh\s+|fica\s+|ficar\s+|igual\s+a\s+|igual\s+|de\s+|do\s+|da\s+|para\s+|pra\s+|com\s+|como\s+|(?:coloca|coloque|colocar|poe|bota|preenche|preencha|preencher|escreve|escreva|escrever|digita|digite|insere|insira)\s+(?:com\s+)?|(?:o|a)\s+(?:valor|numero|texto|nome|telefone|quantidade)\s+(?:de\s+|do\s+|da\s+)?|o\s+|a\s+|os\s+|as\s+|[,.:;=-]+\s*)+/

const units: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
}
const scales: Record<string, number> = { mil: 1_000, milhao: 1_000_000, milhoes: 1_000_000, bilhao: 1_000_000_000, bilhoes: 1_000_000_000 }
const ignoredNumberWords = new Set(['r$', 'r', '$', 'reais', 'real', 'e', 'metros', 'metro', 'm2', 'quadrados', 'quadrado', 'm', 'por', 'mes', 'mensal', 'mensais', 'ano', 'anual', 'anuais'])

/** Número escrito com dígitos, no padrão brasileiro: 1.500.000 / 1.200 / 3,5 / 1.200.000,50. */
function digitToken(token: string): { value: number; plainDigits: string | null } | null {
  const cleaned = token.replace(/^r\$/, '').replace(/[^0-9.,]/g, '').replace(/[.,]+$/, '')
  if (!/\d/.test(cleaned)) return null
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) return { value: Number(cleaned.replace(/\./g, '').replace(',', '.')), plainDigits: null }
  if (/^\d+,\d{1,2}$/.test(cleaned)) return { value: Number(cleaned.replace(',', '.')), plainDigits: null }
  if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) return { value: Number(cleaned.replace(/,/g, '')), plainDigits: null }
  if (/^\d+$/.test(cleaned)) return { value: Number(cleaned), plainDigits: cleaned }
  const value = Number(cleaned.replace(/,/g, '.'))
  return Number.isFinite(value) ? { value, plainDigits: null } : null
}

/**
 * Lê o número exatamente como falado:
 * "1.500.000" → 1500000 · "R$ 1.200" → 1200 · "1 500 000" → 1500000 · "1 milhão e 200 mil" → 1200000
 * "1 milhão e meio" → 1500000 · "três mil e quinhentos" → 3500 · "noventa e cinco" → 95.
 */
export function parseSpokenNumber(text: string): number | null {
  const tokens = normalize(text).replace(/(\d)\s*k\b/g, '$1 mil').split(' ').filter(Boolean)
  let total = 0
  let current = 0
  let lastScale = 0
  let found = false
  let previousWasDigitGroup = false
  for (const token of tokens) {
    const digits = digitToken(token)
    if (digits) {
      // "1 500 000": grupos de 3 dígitos separados por espaço continuam o mesmo número.
      if (previousWasDigitGroup && digits.plainDigits?.length === 3) current = current * 1000 + digits.value
      else current += digits.value
      previousWasDigitGroup = digits.plainDigits != null
      found = true
      continue
    }
    previousWasDigitGroup = false
    if (token in units) { current += units[token]; found = true; continue }
    if (token in scales) {
      total += (current || 1) * scales[token]
      lastScale = scales[token]
      current = 0
      found = true
      continue
    }
    if ((token === 'meio' || token === 'meia') && lastScale) { total += lastScale / 2; continue }
    if (ignoredNumberWords.has(token)) continue
    if (found) break
  }
  if (!found) return null
  return Math.round((total + current) * 100) / 100
}

const digitWords: Record<string, string> = { zero: '0', um: '1', uma: '1', dois: '2', duas: '2', tres: '3', quatro: '4', cinco: '5', seis: '6', meia: '6', sete: '7', oito: '8', nove: '9' }

function spokenDigits(text: string): string {
  return normalize(text).split(' ').map((token) => digitWords[token] ?? token.replace(/\D/g, '')).join('')
}

/** CEP falado dígito a dígito ou em blocos: "sete zero seis seis três zero zero zero" / "70673 000". */
export function parseZip(text: string): string | null {
  const digits = spokenDigits(text)
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : null
}

/** Telefone com DDD: "61 99944 9411" → (61) 99944-9411. */
export function parsePhone(text: string): string | null {
  let digits = spokenDigits(text)
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2)
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  return null
}

/** Pontuação ditada na descrição: "vírgula", "ponto final", "nova linha"... */
export function applyDictationPunctuation(text: string): string {
  return text
    .replace(/\s*\b(?:nova linha|próxima linha|proxima linha|novo parágrafo|novo paragrafo|parágrafo|paragrafo)\b\s*/gi, '\n')
    .replace(/\s*\b(?:ponto final|ponto parágrafo|ponto paragrafo)\b\s*/gi, '. ')
    .replace(/\s*\b(?:vírgula|virgula)\b\s*/gi, ', ')
    .replace(/\s*\b(?:dois pontos)\b\s*/gi, ': ')
    .replace(/\s*\b(?:ponto de exclamação|ponto de exclamacao)\b\s*/gi, '! ')
    .replace(/\s*\b(?:ponto de interrogação|ponto de interrogacao)\b\s*/gi, '? ')
    .replace(/([.!?]\s+|\n)([a-zà-ú])/g, (_match, separator: string, letter: string) => separator + letter.toUpperCase())
    .replace(/ +\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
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

export function bestMatch<T>(heard: string, options: T[], label: (option: T) => string, minimum = 0.5): T | null {
  const value = normalize(heard)
  let best: { option: T; score: number } | null = null
  for (const option of options) {
    const score = similarity(value, normalize(label(option)))
    if (score > (best?.score ?? 0)) best = { option, score }
  }
  return best && best.score >= minimum ? best.option : null
}

const currency = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 })
const shortLabel = (field: VoiceField) => field.label.replace(/ \(.*\)$/, '')

/** Recorta do texto original (com acentos e maiúsculas) a parte que começa no caractere `normalizedStart` do texto normalizado. */
function originalFrom(original: string, normalizedStart: number): string {
  const wordsBefore = normalize(original).slice(0, normalizedStart).split(' ').filter(Boolean).length
  return original.trim().split(/\s+/).slice(wordsBefore).join(' ')
}

/** Em campos de texto só tira verbos/ligações ("coloca", "vai ser", "o nome é"), nunca artigos do próprio texto. */
const textFillerPattern = /^(?:(?:vai|vao|deve|devem|precisa|tem\s+que|tem\s+de)\s+ser\s+|sera\s+|seja\s+|e\s+|eh\s+|fica\s+|igual\s+a\s+|(?:coloca|coloque|colocar|poe|bota|preenche|preencha|preencher|escreve|escreva|escrever|digita|digite|insere|insira)\s+(?:com\s+|o\s+texto\s+|a\s+frase\s+)?|(?:o|a)\s+(?:nome|texto|titulo|endereco|complemento|bairro|cidade|estado)\s+(?:e\s+|eh\s+|sera\s+|vai\s+ser\s+)?|[,.:;=-]+\s*)+/

/** Posição (no texto normalizado) onde o valor começa, depois das palavras de ligação. */
function valueStartAfterFiller(normalized: string, start: number, end: number, text: boolean): number {
  let position = start
  while (normalized[position] === ' ') position++
  const match = (text ? textFillerPattern : valueFillerPattern).exec(normalized.slice(position, end))
  return position + (match ? match[0].length : 0)
}

function resolve(field: VoiceField, transcript: string, normalized: string, start: number, end: number, context: VoiceContext): VoiceResult {
  const isText = field.kind === 'text' || field.kind === 'longtext'
  const valueStart = valueStartAfterFiller(normalized, start, end, isText)
  const value = normalized.slice(valueStart, end).replace(/[,;\s]+$/, '').trim()
  const heard = `${shortLabel(field)}: ${value || '(vazio)'}`
  if (!value) return { ok: false, field, heard, message: `Não ouvi o valor de “${shortLabel(field)}”.` }
  switch (field.kind) {
    case 'text':
    case 'longtext': {
      const wordCount = normalized.slice(valueStart, end).split(' ').filter(Boolean).length
      let text = originalFrom(transcript, valueStart).split(/\s+/).slice(0, wordCount).join(' ').replace(/^[,.:;-]+\s*/, '')
      if (field.kind === 'longtext') text = applyDictationPunctuation(text)
      else text = text.replace(/[.,;]+$/, '')
      text = text.charAt(0).toUpperCase() + text.slice(1)
      return { ok: true, field, patch: { [field.key]: text }, display: text }
    }
    case 'money': {
      const number = parseSpokenNumber(value)
      if (number == null) return { ok: false, field, heard, message: `Não entendi o valor de “${shortLabel(field)}”. Fale o número, por exemplo “1.500.000”.` }
      const patch: Record<string, unknown> = { [field.key]: number }
      let display = currency(number)
      if (field.key === 'property_tax') {
        if (/\b(por ano|anual|ao ano|anuais)\b/.test(value)) { patch.tax_frequency = 'ANUAL'; display += ' · anual' }
        else if (/\b(por mes|mensal|ao mes|mensais)\b/.test(value)) { patch.tax_frequency = 'MENSAL'; display += ' · mensal' }
      }
      return { ok: true, field, patch, display }
    }
    case 'number':
    case 'integer': {
      const number = parseSpokenNumber(value)
      if (number == null) return { ok: false, field, heard, message: `Não entendi o número de “${shortLabel(field)}”.` }
      const final = field.kind === 'integer' ? Math.round(number) : number
      return { ok: true, field, patch: { [field.key]: final }, display: field.kind === 'number' ? `${final.toLocaleString('pt-BR')} m²` : String(final) }
    }
    case 'zip': {
      const zip = parseZip(value)
      return zip ? { ok: true, field, patch: { zip_code: zip }, display: zip } : { ok: false, field, heard, message: 'O CEP precisa ter 8 números. Fale de novo, número por número.' }
    }
    case 'phone': {
      const phone = parsePhone(value)
      return phone ? { ok: true, field, patch: { [field.key]: phone }, display: phone } : { ok: false, field, heard, message: 'O telefone precisa ter DDD + número (10 ou 11 dígitos). Fale de novo.' }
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
        const both = /\b(ambos|os dois|as duas|venda e aluguel|aluguel e venda)\b/.test(value)
        const purpose = both ? 'AMBOS' : /\b(alug|locacao)/.test(value) ? 'ALUGUEL' : /\bvend/.test(value) ? 'VENDA' : null
        const labels: Record<string, string> = { VENDA: 'Venda', ALUGUEL: 'Aluguel', AMBOS: 'Venda e aluguel' }
        return purpose ? { ok: true, field, patch: { purpose }, display: labels[purpose] } : { ok: false, field, heard, message: 'Finalidade: diga venda, aluguel ou venda e aluguel.' }
      }
      if (field.key === 'tax_frequency') {
        const frequency = /\b(anual|ano|por ano)\b/.test(value) ? 'ANUAL' : /\b(mensal|mes|por mes)\b/.test(value) ? 'MENSAL' : null
        return frequency ? { ok: true, field, patch: { tax_frequency: frequency }, display: frequency === 'ANUAL' ? 'Anual' : 'Mensal' } : { ok: false, field, heard, message: 'Frequência do IPTU: diga mensal ou anual.' }
      }
      return { ok: false, field, heard, message: 'Campo não suportado.' }
    }
    case 'member': {
      const members = field.key === 'captor_id' ? context.captors : context.brokers
      if (/^(ninguem|nenhum|nenhuma|nao atribuido|sem)$/.test(value)) return { ok: true, field, patch: { [field.key]: null }, display: 'Não atribuído' }
      const match = bestMatch(value, members, (member) => member.name)
      return match ? { ok: true, field, patch: { [field.key]: match.id }, display: match.name } : { ok: false, field, heard, message: `Não encontrei “${value}” na equipe de ${field.key === 'captor_id' ? 'captadores' : 'corretores'}.` }
    }
  }
}

function aliasAt(text: string, position: number, entries: AliasEntry[], allowStartOnly: boolean): AliasEntry | null {
  const rest = text.slice(position)
  return entries.find((entry) => (allowStartOnly || !entry.startOnly) && new RegExp(`^${escapeRegex(entry.alias)}(?=\\s|$|[,.:])`).test(rest)) ?? null
}

/**
 * Interpreta uma frase final do reconhecimento de voz.
 * - Com seção e/ou "campo" ("em valores, no campo preço de venda, 1.500.000"): um único campo, só daquela seção.
 * - Começando pelo nome do campo ("preço de venda 1 milhão"): pode ter vários campos na mesma frase.
 * - `strictStart`: só aceita se a frase começar por um campo (usado durante o ditado da descrição).
 */
export function interpretSpeech(transcript: string, context: VoiceContext, options: { strictStart?: boolean } = {}): VoiceAction {
  const normalized = normalize(transcript)
  if (!normalized) return { action: 'none', heard: transcript }
  if (/^(desfazer|desfaz|corrigir|corrige|apagar ultimo|apaga o ultimo|apagar o ultimo)$/.test(normalized)) return { action: 'undo' }
  if (/^(parar|para|pare|desligar|desliga|encerrar|encerra|parar microfone|desligar microfone|desliga o microfone)$/.test(normalized)) return { action: 'stop' }
  if (/^(fim da descricao|terminar descricao|terminei a descricao|encerrar descricao|fim do texto)$/.test(normalized)) return { action: 'end-dictation' }

  // 1) Seção (opcional) e "campo" (opcional) no começo.
  let position = 0
  const skip = (pattern: RegExp) => {
    while (normalized[position] === ' ') position++
    const match = pattern.exec(normalized.slice(position))
    if (match && match[0]) position += match[0].length
    return Boolean(match && match[0])
  }
  skip(fillerPattern)
  let section: (typeof voiceSections)[number] | null = null
  const sectionMatch = sectionIndex.find(({ alias }) => new RegExp(`^${escapeRegex(alias)}(?=\\s|$|[,.:])`).test(normalized.slice(position)))
  if (sectionMatch) {
    section = sectionMatch.section
    position += sectionMatch.alias.length
    skip(fillerPattern)
  }
  const explicitField = skip(campoPattern)
  if (explicitField) skip(fillerPattern)

  const candidates = section ? aliasIndex.filter((entry) => entry.field.section === section!.id) : aliasIndex
  const head = aliasAt(normalized, position, candidates, true)

  if (!head) {
    if (section || explicitField) {
      const spoken = normalized.slice(position).split(' ').slice(0, 4).join(' ')
      return { action: 'commands', results: [{ ok: false, heard: transcript, message: section ? `Não achei o campo “${spoken}” em ${section.name}.` : `Não achei o campo “${spoken}”.` }] }
    }
    if (options.strictStart) return { action: 'none', heard: transcript }
    return numberFirst(normalized, context) ?? { action: 'none', heard: transcript }
  }

  const valueStart = position + head.alias.length
  const single = Boolean(section || explicitField) || head.field.kind === 'text' || head.field.kind === 'longtext'
  if (single) {
    return { action: 'commands', results: [resolve(head.field, transcript, normalized, valueStart, normalized.length, context)] }
  }

  // 2) Vários campos na mesma frase ("condomínio 1.100 IPTU 3.500 por ano"): só nomes específicos dividem a frase.
  const results: VoiceResult[] = []
  let current = { field: head.field, start: valueStart }
  let cursor = valueStart
  while (cursor < normalized.length) {
    const next = normalized.indexOf(' ', cursor)
    if (next < 0) break
    cursor = next + 1
    const entry = aliasAt(normalized, cursor, aliasIndex, false)
    if (!entry || current.field.kind === 'text') continue
    results.push(resolve(current.field, transcript, normalized, current.start, cursor, context))
    current = { field: entry.field, start: cursor + entry.alias.length }
    cursor = current.start
  }
  results.push(resolve(current.field, transcript, normalized, current.start, normalized.length, context))
  return { action: 'commands', results }
}

/** "3 quartos 2 vagas 95 metros de área total": número antes do nome do campo. */
function numberFirst(normalized: string, context: VoiceContext): VoiceAction | null {
  const found: Array<{ entry: AliasEntry; start: number }> = []
  for (let cursor = 0; cursor < normalized.length;) {
    const entry = aliasAt(normalized, cursor, aliasIndex, false)
    if (entry && ['integer', 'number', 'money'].includes(entry.field.kind)) {
      found.push({ entry, start: cursor })
      cursor += entry.alias.length
    }
    const next = normalized.indexOf(' ', cursor)
    if (next < 0) break
    cursor = next + 1
  }
  if (!found.length || parseSpokenNumber(normalized.slice(0, found[0].start)) == null) return null
  const transcript = normalized
  return {
    action: 'commands',
    results: found.map(({ entry, start }, index) => {
      const from = index ? found[index - 1].start + found[index - 1].entry.alias.length : 0
      return resolve(entry.field, transcript, normalized, from, start, context)
    }),
  }
}
