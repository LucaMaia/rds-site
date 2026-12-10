/**
 * Cadastro de imóvel por texto (gratuito, sem IA no site).
 * O usuário copia o prompt padrão (buildImportPrompt), cola numa IA de sua preferência junto com as
 * informações do imóvel e traz de volta o bloco "=== CADASTRO RDS === … === FIM ===".
 * parseImportText lê esse bloco e devolve as alterações, o que faltou e o que não foi reconhecido.
 * Campos de marcar (caixinhas), fotos, vídeos e links ficam de fora: são preenchidos à mão.
 */
import { dfImoveisSubtypes, dfImoveisTypes } from './dfimoveis.ts'
import { vrsyncPropertyTypes } from './vrsync.ts'
import { bestMatch, normalize, type VoiceContext } from './voiceCommands.ts'

type Kind = 'text' | 'longtext' | 'money' | 'number' | 'integer' | 'zip' | 'phone' | 'choice' | 'member'

interface ImportField {
  key: string
  label: string
  kind: Kind
  group: string
  aliases?: string[]
  hint?: string
  required?: boolean
}

export const blockStart = '=== CADASTRO RDS ==='
export const blockEnd = '=== FIM ==='

const importFields: ImportField[] = [
  { key: 'title', label: 'Título', kind: 'text', group: 'Identificação', aliases: ['título do imóvel', 'título do anúncio'], required: true },
  { key: 'type', label: 'Tipo de imóvel', kind: 'choice', group: 'Identificação', aliases: ['tipo do imóvel', 'tipo'], required: true },
  { key: 'purpose', label: 'Finalidade', kind: 'choice', group: 'Identificação', required: true },
  { key: 'status', label: 'Status', kind: 'choice', group: 'Identificação', hint: 'se eu não disser, use Criado' },
  { key: 'captor_id', label: 'Captador', kind: 'member', group: 'Identificação', aliases: ['captadora'], required: true },
  { key: 'broker_id', label: 'Corretor de atendimento', kind: 'member', group: 'Identificação', aliases: ['corretor', 'corretora', 'corretora de atendimento'] },
  { key: 'zip_code', label: 'CEP', kind: 'zip', group: 'Localização' },
  { key: 'state', label: 'Estado', kind: 'text', group: 'Localização', hint: 'nome por extenso, ex.: Distrito Federal', required: true },
  { key: 'city', label: 'Cidade', kind: 'text', group: 'Localização', required: true },
  { key: 'neighborhood', label: 'Região / bairro', kind: 'text', group: 'Localização', aliases: ['bairro', 'região', 'região/bairro'], required: true },
  { key: 'address', label: 'Endereço', kind: 'text', group: 'Localização', aliases: ['logradouro'], required: true },
  { key: 'number', label: 'Número', kind: 'text', group: 'Localização', aliases: ['número do endereço'] },
  { key: 'complement', label: 'Complemento', kind: 'text', group: 'Localização' },
  { key: 'sale_price', label: 'Preço de venda', kind: 'money', group: 'Valores', aliases: ['valor de venda', 'preço de venda (r$)'] },
  { key: 'rent_price', label: 'Preço de aluguel mensal', kind: 'money', group: 'Valores', aliases: ['preço de aluguel', 'valor do aluguel', 'aluguel', 'preço de aluguel mensal (r$)'] },
  { key: 'condo_fee', label: 'Condomínio mensal', kind: 'money', group: 'Valores', aliases: ['condomínio', 'taxa de condomínio', 'condomínio mensal (r$)'] },
  { key: 'property_tax', label: 'IPTU', kind: 'money', group: 'Valores', aliases: ['valor do iptu', 'iptu (r$)'] },
  { key: 'tax_frequency', label: 'Frequência do IPTU', kind: 'choice', group: 'Valores' },
  { key: 'total_area', label: 'Área total (m²)', kind: 'number', group: 'Características básicas', aliases: ['área total'] },
  { key: 'private_area', label: 'Área privativa (m²)', kind: 'number', group: 'Características básicas', aliases: ['área privativa', 'área útil'] },
  { key: 'suites', label: 'Suítes', kind: 'integer', group: 'Características básicas', aliases: ['suíte'] },
  { key: 'bathrooms', label: 'Banheiros', kind: 'integer', group: 'Características básicas', aliases: ['banheiro'], required: true },
  { key: 'parking_spaces', label: 'Vagas', kind: 'integer', group: 'Características básicas', aliases: ['vagas de garagem', 'vaga'], required: true },
  { key: 'floor', label: 'Andar', kind: 'integer', group: 'Características básicas' },
  { key: 'construction_year', label: 'Ano de construção', kind: 'integer', group: 'Características básicas' },
  { key: 'owner_name', label: 'Nome do proprietário', kind: 'text', group: 'Dados do proprietário', aliases: ['proprietário', 'nome da proprietária'], required: true },
  { key: 'owner_phone', label: 'Telefone do proprietário', kind: 'phone', group: 'Dados do proprietário', aliases: ['telefone da proprietária', 'celular do proprietário'], required: true },
  { key: 'living_rooms', label: 'Quantidade de salas', kind: 'integer', group: 'Salas e área social', aliases: ['salas'] },
  { key: 'bedrooms', label: 'Quantidade de dormitórios', kind: 'integer', group: 'Área íntima', aliases: ['dormitórios', 'quartos', 'quantidade de quartos'], required: true },
  { key: 'olx_property_type', label: 'Tipo no Grupo OLX / Wimóveis', kind: 'choice', group: 'Portais', aliases: ['tipo no grupo olx', 'tipo no wimóveis', 'tipo do imóvel no portal'], hint: 'opcional; se não tiver certeza, escreva NÃO INFORMADO que o site escolhe sozinho' },
  { key: 'dfimoveis_type', label: 'Tipo no DF Imóveis', kind: 'choice', group: 'Portais' },
  { key: 'dfimoveis_subtype', label: 'Subtipo no DF Imóveis', kind: 'choice', group: 'Portais' },
  { key: 'land_area', label: 'Área do terreno (m²)', kind: 'number', group: 'Portais', aliases: ['área do terreno'] },
  { key: 'description', label: 'Descrição', kind: 'longtext', group: 'Descrição', aliases: ['descrição completa', 'descrição do imóvel'], required: true },
]

const purposeOptions = [['VENDA', 'Venda'], ['ALUGUEL', 'Aluguel'], ['AMBOS', 'Venda e aluguel']] as const
const frequencyOptions = [['MENSAL', 'Mensal'], ['ANUAL', 'Anual']] as const

function optionsFor(field: ImportField, context: VoiceContext): string[] | null {
  switch (field.key) {
    case 'type': return context.propertyTypes
    case 'purpose': return purposeOptions.map(([, label]) => label)
    case 'status': return context.statuses.map((status) => status.label)
    case 'tax_frequency': return frequencyOptions.map(([, label]) => label)
    case 'captor_id': return context.captors.map((member) => member.name)
    case 'broker_id': return context.brokers.map((member) => member.name)
    case 'olx_property_type': return vrsyncPropertyTypes.map(([, label]) => label)
    case 'dfimoveis_type': return [...dfImoveisTypes]
    default: return null
  }
}

/** Prompt padrão que o usuário cola na IA dele. Gerado na hora com as opções atuais do site. */
export function buildImportPrompt(context: VoiceContext): string {
  const required = importFields.filter((field) => field.required).map((field) => field.label)
  const optionLines = importFields.flatMap((field) => {
    const options = optionsFor(field, context)
    return options?.length ? [`- ${field.label}: ${options.join(' | ')}`] : []
  })
  const subtypeLines = Object.entries(dfImoveisSubtypes).map(([type, subtypes]) => `  • ${type}: ${subtypes.join(' | ')}`)
  const blockLines = importFields.map((field) => `${field.label}:${field.hint ? ` (${field.hint})` : ''}`)

  return [
    'INSTRUÇÕES PARA A IA — ASSISTENTE DE CADASTRO DE IMÓVEIS DA RDS IMÓVEIS',
    '',
    'Você vai transformar as informações que eu der sobre um imóvel no MODELO DE CADASTRO que está no final desta mensagem. Eu vou copiar a sua resposta e colar no sistema da RDS, que só entende esse modelo. O trabalho tem 2 etapas:',
    '',
    'ETAPA 1 — AGORA',
    'Não gere nada ainda. Responda apenas: "Pronto! Me conte as informações do imóvel do seu jeito."',
    '',
    'ETAPA 2 — QUANDO EU MANDAR AS INFORMAÇÕES',
    '1. Confira se eu informei todos os ITENS OBRIGATÓRIOS (lista abaixo).',
    '2. Se faltar algum, NÃO gere o modelo ainda. Liste exatamente o que falta e avise: "Se você seguir sem essas informações, o cadastro provavelmente não vai preencher todos os campos." Só gere o modelo quando eu mandar o que falta ou disser para seguir mesmo assim; nesse caso, escreva NÃO INFORMADO nesses itens.',
    '3. Com tudo certo, responda SOMENTE com o MODELO DE CADASTRO preenchido, dentro de um bloco de código. Mantenha as linhas na mesma ordem e com os mesmos nomes de item do modelo, sem negrito, sem tópicos e sem texto antes ou depois do bloco.',
    '4. NUNCA escreva um novo prompt, um resumo ou uma lista de orientações: a resposta é o modelo preenchido.',
    '5. Se eu pedir ajustes depois, devolva o modelo completo de novo, já corrigido.',
    '',
    'REGRAS DE PREENCHIMENTO',
    '- Nunca invente dados: preços, endereço, metragens, quantidades, nomes e telefones só podem vir do que eu disser. O que eu não informar fica NÃO INFORMADO.',
    '- Melhore a redação do Título (curto e atrativo, até 80 caracteres) e da Descrição (texto de anúncio em parágrafos, sem exageros e sem inventar características).',
    '- Nos itens com opções, use exatamente uma das OPÇÕES PERMITIDAS, escrita igual.',
    '- Valores e números: só algarismos, sem R$ e sem pontos de milhar (ex.: 1500000). Decimais com vírgula (ex.: 85,5). Telefone com DDD. CEP com 8 números.',
    '- Não inclua diferenciais, infraestrutura, lazer, armários, pisos, fotos, vídeos nem links: isso é marcado direto no site.',
    '- A Descrição é sempre o último item e pode ter vários parágrafos.',
    '',
    'ITENS OBRIGATÓRIOS (cobre se faltarem)',
    ...required.map((label) => `- ${label}`),
    '- Preço de venda (se a finalidade for Venda ou Venda e aluguel) e/ou Preço de aluguel mensal (se for Aluguel ou Venda e aluguel)',
    '- Área total ou Área privativa',
    '',
    'OPÇÕES PERMITIDAS',
    ...optionLines,
    '- Subtipo no DF Imóveis (depende do Tipo no DF Imóveis):',
    ...subtypeLines,
    '',
    'MODELO DE CADASTRO (preencha depois do ":" de cada linha e devolva dentro de um bloco de código)',
    blockStart,
    ...blockLines,
    blockEnd,
    '',
    'Lembre-se: agora é a ETAPA 1. Responda só que está pronto e aguarde as informações do imóvel.',
  ].join('\n')
}

export interface ImportReport {
  patch: Record<string, unknown>
  filled: Array<{ key: string; label: string; display: string }>
  missing: string[]
  invalid: Array<{ label: string; value: string; message: string }>
  foundBlock: boolean
}

const fieldByName = new Map<string, ImportField>()
for (const field of importFields) {
  for (const name of [field.label, ...(field.aliases ?? [])]) fieldByName.set(normalize(name).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(), field)
}
const labelKey = (text: string) => normalize(text.replace(/\(.*?\)/g, ' ')).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const lookupField = (name: string) => fieldByName.get(labelKey(name)) ?? fieldByName.get(normalize(name).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim())

/** Número escrito: "1500000", "1.500.000", "R$ 1.500.000,00", "85,5", "85.5 m²". */
export function parseWrittenNumber(raw: string): number | null {
  let text = raw.replace(/r\$|m²|m2|reais|metros( quadrados)?/gi, '').replace(/\s+/g, '').trim()
  if (!/\d/.test(text)) return null
  text = text.replace(/[^\d.,-]/g, '')
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '')
  const number = Number(text)
  return Number.isFinite(number) && number >= 0 ? number : null
}

const currency = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 })
const isEmptyValue = (value: string) => !value.trim() || /^(nao informado|n\/?a|-+|nenhum|nenhuma|sem informacao|nao se aplica)\.?$/.test(normalize(value))

function exactOption<T extends readonly [string, string]>(value: string, options: readonly T[]): T | null {
  const target = normalize(value)
  return options.find(([, label]) => normalize(label) === target) ?? bestMatch(value, [...options], ([, label]) => label, 0.8)
}

function resolveValue(field: ImportField, value: string, context: VoiceContext, patch: Record<string, unknown>): { ok: true; patch: Record<string, unknown>; display: string } | { ok: false; message: string } {
  switch (field.kind) {
    case 'text': return { ok: true, patch: { [field.key]: value.replace(/\s+/g, ' ').trim() }, display: value.trim() }
    case 'longtext': {
      const text = value.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
      return { ok: true, patch: { [field.key]: text }, display: text.length > 90 ? `${text.slice(0, 90)}…` : text }
    }
    case 'money': {
      const number = parseWrittenNumber(value)
      return number == null ? { ok: false, message: 'Valor não é um número.' } : { ok: true, patch: { [field.key]: number }, display: currency(number) }
    }
    case 'number':
    case 'integer': {
      const number = parseWrittenNumber(value)
      if (number == null) return { ok: false, message: 'Não é um número.' }
      const final = field.kind === 'integer' ? Math.round(number) : number
      return { ok: true, patch: { [field.key]: final }, display: field.kind === 'number' ? `${final.toLocaleString('pt-BR')} m²` : String(final) }
    }
    case 'zip': {
      const digits = value.replace(/\D/g, '')
      return digits.length === 8 ? { ok: true, patch: { zip_code: `${digits.slice(0, 5)}-${digits.slice(5)}` }, display: `${digits.slice(0, 5)}-${digits.slice(5)}` } : { ok: false, message: 'O CEP precisa ter 8 números.' }
    }
    case 'phone': {
      let digits = value.replace(/\D/g, '')
      if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2)
      const phone = digits.length === 11 ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}` : digits.length === 10 ? `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}` : null
      return phone ? { ok: true, patch: { [field.key]: phone }, display: phone } : { ok: false, message: 'Telefone precisa ter DDD + número.' }
    }
    case 'member': {
      const members = field.key === 'captor_id' ? context.captors : context.brokers
      const match = members.find((member) => normalize(member.name) === normalize(value)) ?? bestMatch(value, members, (member) => member.name, 0.8)
      return match ? { ok: true, patch: { [field.key]: match.id }, display: match.name } : { ok: false, message: `Não existe na equipe. Opções: ${members.map((member) => member.name).join(', ') || 'nenhuma cadastrada'}.` }
    }
    case 'choice': {
      const fail = (options: string[]) => ({ ok: false as const, message: `Opção não reconhecida. Use: ${options.join(', ')}.` })
      if (field.key === 'type') {
        const match = context.propertyTypes.find((type) => normalize(type) === normalize(value)) ?? bestMatch(value, context.propertyTypes, (type) => type, 0.8)
        return match ? { ok: true, patch: { type: match }, display: match } : fail(context.propertyTypes)
      }
      if (field.key === 'status') {
        const match = context.statuses.find((status) => normalize(status.label) === normalize(value) || normalize(status.value) === normalize(value)) ?? bestMatch(value, context.statuses, (status) => status.label, 0.8)
        return match ? { ok: true, patch: { status: match.value }, display: match.label } : fail(context.statuses.map((status) => status.label))
      }
      if (field.key === 'purpose') {
        const both = /\b(ambos|ambas|venda e aluguel|aluguel e venda|venda e locacao)\b/.test(normalize(value))
        const match = both ? purposeOptions[2] : exactOption(value, purposeOptions)
        return match ? { ok: true, patch: { purpose: match[0] }, display: match[1] } : fail(purposeOptions.map(([, label]) => label))
      }
      if (field.key === 'tax_frequency') {
        const match = exactOption(value, frequencyOptions)
        return match ? { ok: true, patch: { tax_frequency: match[0] }, display: match[1] } : fail(frequencyOptions.map(([, label]) => label))
      }
      if (field.key === 'olx_property_type') {
        const match = exactOption(value, vrsyncPropertyTypes)
        return match ? { ok: true, patch: { olx_property_type: match[0] }, display: match[1] } : fail(vrsyncPropertyTypes.map(([, label]) => label))
      }
      if (field.key === 'dfimoveis_type') {
        const types = [...dfImoveisTypes] as string[]
        const match = types.find((type) => normalize(type) === normalize(value)) ?? bestMatch(value, types, (type) => type, 0.8)
        return match ? { ok: true, patch: { dfimoveis_type: match, dfimoveis_subtype: null }, display: match } : fail(types)
      }
      if (field.key === 'dfimoveis_subtype') {
        const type = patch.dfimoveis_type as string | undefined
        if (!type) return { ok: false, message: 'Informe primeiro o Tipo no DF Imóveis.' }
        const subtypes = dfImoveisSubtypes[type] ?? []
        const match = subtypes.find((subtype) => normalize(subtype) === normalize(value)) ?? bestMatch(value, subtypes, (subtype) => subtype, 0.8)
        return match ? { ok: true, patch: { dfimoveis_subtype: match }, display: match } : fail(subtypes)
      }
      return { ok: false, message: 'Campo não suportado.' }
    }
  }
}

/** Lê o texto devolvido pela IA. Aceita o bloco com ou sem os marcadores, com negrito, travessões etc. */
export function parseImportText(input: string, context: VoiceContext): ImportReport {
  const clean = input.replace(/\r\n?/g, '\n').replace(/```[a-z]*\n?/gi, '').replace(/\*\*|__/g, '')
  // O marcador só vale quando está sozinho na linha (uma menção a ele no meio de um texto não conta).
  const start = /^[ \t>`]*=+\s*cadastro\s+rds\s*=+[ \t`]*$/im.exec(clean)
  let body = start ? clean.slice(start.index + start[0].length) : clean
  const end = /^[ \t>`]*=+\s*fim\s*=+[ \t`]*$/im.exec(body)
  if (end) body = body.slice(0, end.index)
  const raw = new Map<ImportField, string>()
  const readLines = (text: string, strictBlock: boolean) => {
    raw.clear()
    let current: ImportField | null = null
    for (const line of text.split('\n')) {
      const heading = /^\s*#{1,6}\s+(.+?)\s*:?\s*$/.exec(line)
      if (current?.kind === 'longtext') {
        // Dentro do bloco, a Descrição vai até o fim. Fora dele, para no próximo título (## ...).
        if (!strictBlock && heading) { current = null; continue }
        raw.set(current, `${raw.get(current) ?? ''}\n${line}`)
        continue
      }
      const headingField = heading ? lookupField(heading[1]) : undefined
      if (headingField?.kind === 'longtext') { current = headingField; raw.set(headingField, ''); continue }
      const match = /^\s*(?:[-*•]\s*|\d+[.)]\s*)?([^:\n]{2,70}?)\s*:\s*(.*)$/.exec(line)
      const field = match ? lookupField(match[1]) : undefined
      if (field && match) { current = field; raw.set(field, match[2]) }
    }
  }
  readLines(body, Boolean(start))
  // Bloco vazio ou fora do padrão: tenta ler o texto inteiro.
  if (start && raw.size === 0) readLines(clean, false)
  const foundBlock = Boolean(start) && raw.size > 0

  const patch: Record<string, unknown> = {}
  const filled: ImportReport['filled'] = []
  const invalid: ImportReport['invalid'] = []
  const empty = new Set<string>()
  // DF Imóveis: o tipo precisa ser lido antes do subtipo.
  const ordered = [...raw.entries()].sort(([a], [b]) => (a.key === 'dfimoveis_subtype' ? 1 : 0) - (b.key === 'dfimoveis_subtype' ? 1 : 0))
  for (const [field, value] of ordered) {
    const text = value.replace(/\s*\((?:se eu n[aã]o|opcional|nome por extenso)[^)]*\)\s*$/i, '').trim()
    if (isEmptyValue(text)) { empty.add(field.key); continue }
    const result = resolveValue(field, text, context, patch)
    if (result.ok) {
      Object.assign(patch, result.patch)
      filled.push({ key: field.key, label: field.label, display: result.display })
    } else {
      invalid.push({ label: field.label, value: text.length > 60 ? `${text.slice(0, 60)}…` : text, message: result.message })
    }
  }

  const has = (key: string) => key in patch
  const missing = importFields.filter((field) => field.required && !has(field.key)).map((field) => field.label)
  const purpose = patch.purpose as string | undefined
  if ((purpose === 'VENDA' || purpose === 'AMBOS') && !has('sale_price')) missing.push('Preço de venda')
  if ((purpose === 'ALUGUEL' || purpose === 'AMBOS') && !has('rent_price')) missing.push('Preço de aluguel mensal')
  if (!purpose && !has('sale_price') && !has('rent_price')) missing.push('Preço de venda ou de aluguel')
  if (!has('total_area') && !has('private_area')) missing.push('Área total ou área privativa')

  return { patch, filled, missing, invalid, foundBlock }
}
