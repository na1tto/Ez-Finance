export type OfxTransaction = { fitId: string; postedOn: string; amount: string; memo: string; name: string }
/** Motivo para recusar um arquivo que é OFX; quando presente, `transactions` vem vazio. */
export type OfxRefusal = 'too-many' | 'accounts'
export type OfxStatement = { bankId: string; accountId: string; transactions: OfxTransaction[]; refusal?: OfxRefusal }

const maximumTransactions = 2000

const headerBytes = 2048
const windows1252Header = /CHARSET\s*:\s*(?:1252|ISO-8859-1)|encoding\s*=\s*["'](?:ISO-8859-1|windows-1252)["']/i

export function decodeOfx(bytes: Uint8Array): string {
  const hasBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
  const content = hasBom ? bytes.subarray(3) : bytes
  const header = new TextDecoder('latin1').decode(content.subarray(0, headerBytes))
  return new TextDecoder(windows1252Header.test(header) ? 'windows-1252' : 'utf-8').decode(content)
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decodeEntities = (value: string) =>
  value.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => entities[name] ?? '')

const emptyTransaction = (): OfxTransaction => ({ fitId: '', postedOn: '', amount: '', memo: '', name: '' })

function postedOn(value: string): string {
  const digits = /^(\d{4})(\d{2})(\d{2})/.exec(value)
  return digits ? `${digits[1]}-${digits[2]}-${digits[3]}` : ''
}

function setField(transaction: OfxTransaction, tag: string, value: string) {
  if (tag === 'FITID') transaction.fitId = value
  else if (tag === 'DTPOSTED') transaction.postedOn = postedOn(value)
  else if (tag === 'TRNAMT') transaction.amount = value
  else if (tag === 'MEMO') transaction.memo = value
  else if (tag === 'NAME') transaction.name = value
}

// Guarda o banco e a conta do arquivo; devolve false se aparecer um segundo valor diferente.
function sameAccount(statement: OfxStatement, tag: string, value: string): boolean {
  const key = tag === 'BANKID' ? 'bankId' : tag === 'ACCTID' ? 'accountId' : null
  if (!key || !value) return true
  statement[key] ||= value
  return statement[key] === value
}

// SGML não fecha as tags de valor: o valor vai até o próximo "<" ou o fim da linha.
const tagPattern = /<(\/?)([A-Za-z][A-Za-z0-9.]*)>([^<\r\n]*)/g

export function parseOfx(text: string): OfxStatement | null {
  const source = text.replace(/^\uFEFF/, '')
  if (!/<OFX>/i.test(source)) return null
  const statement: OfxStatement = { bankId: '', accountId: '', transactions: [] }
  let current: OfxTransaction | null = null
  const refuse = (refusal: OfxRefusal): OfxStatement => ({ ...statement, transactions: [], refusal })
  const flush = () => {
    if (current) statement.transactions.push(current)
    current = null
  }
  for (const [, closing, rawTag, rawValue] of source.matchAll(tagPattern)) {
    const tag = (rawTag ?? '').toUpperCase()
    const value = decodeEntities((rawValue ?? '').trim())
    if (tag === 'STMTTRN' || tag === 'BANKTRANLIST') {
      flush()
      if (tag === 'STMTTRN' && !closing) {
        if (statement.transactions.length === maximumTransactions) return refuse('too-many')
        current = emptyTransaction()
      }
    } else if (closing) {
      continue
    } else if (current) {
      setField(current, tag, value)
    } else if (!sameAccount(statement, tag, value)) {
      return refuse('accounts')
    }
  }
  flush()
  return statement
}
