import type { OfxTransaction } from '../../../src/finance/model/ofx'

type OfxFileTransaction = Partial<OfxTransaction & { dtPosted: string }>

type OfxFileOptions = {
  format: 'sgml' | 'xml'
  charset?: '1252' | 'UTF-8'
  bankId?: string
  accountId?: string
  transactions: OfxFileTransaction[]
}

const orDefault = (value: string | undefined, fallback: string) => value ?? fallback

// Texto vazio omite a tag, como um banco que não envia o campo.
function transactionFields(t: OfxFileTransaction): [string, string][] {
  const posted = t.dtPosted ?? (t.postedOn ? t.postedOn.replaceAll('-', '') : '20261202120000[-3:BRT]')
  return [
    ['TRNTYPE', 'DEBIT'],
    ['DTPOSTED', posted],
    ['TRNAMT', orDefault(t.amount, '-48.90')],
    ['FITID', orDefault(t.fitId, 'FIT-1')],
    ['NAME', orDefault(t.name, 'LOJA')],
    ['MEMO', orDefault(t.memo, 'Compra')],
  ]
}

export function ofxFile(options: OfxFileOptions): string {
  const xml = options.format === 'xml'
  const leaf = (tag: string, value: string) =>
    value === '' ? [] : [xml ? `<${tag}>${value}</${tag}>` : `<${tag}>${value}`]
  const container = (tag: string, inner: string[]) =>
    xml ? [`<${tag}>`, ...inner, `</${tag}>`] : [`<${tag}>`, ...inner, `</${tag}>`]
  const transactions = options.transactions.flatMap(t =>
    container(
      'STMTTRN',
      transactionFields(t).flatMap(([tag, value]) => leaf(tag, value)),
    ),
  )
  const body = container('OFX', [
    ...container('BANKMSGSRSV1', [
      ...container('STMTTRNRS', [
        ...container('STMTRS', [
          ...container('BANKACCTFROM', [
            ...leaf('BANKID', orDefault(options.bankId, '0033')),
            ...leaf('ACCTID', orDefault(options.accountId, '01002345-6')),
          ]),
          ...container('BANKTRANLIST', transactions),
        ]),
      ]),
    ]),
  ])
  const charset = options.charset ?? 'UTF-8'
  const header = xml
    ? [
        `<?xml version="1.0" encoding="${charset === '1252' ? 'windows-1252' : 'UTF-8'}"?>`,
        '<?OFX OFXHEADER="200" VERSION="220"?>',
      ]
    : [
        'OFXHEADER:100',
        'DATA:OFXSGML',
        'VERSION:102',
        'SECURITY:NONE',
        'ENCODING:USASCII',
        `CHARSET:${charset}`,
        'COMPRESSION:NONE',
        '',
      ]
  return [...header, ...body].join('\n')
}

const windows1252Extras: Record<string, number> = {
  '€': 0x80,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '–': 0x96,
  '—': 0x97,
}

export function encode1252(text: string): Uint8Array {
  return Uint8Array.from(Array.from(text), char => {
    const code = char.codePointAt(0) ?? 0x3f
    return windows1252Extras[char] ?? (code <= 0xff ? code : 0x3f)
  })
}

// O File do jsdom não implementa arrayBuffer(); o navegador sim. Completa só o que falta.
export function uploadOf(content: BlobPart, name = 'extrato.ofx'): File {
  const file = new File([content], name)
  if (typeof file.arrayBuffer === 'function') return file
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content
  return Object.assign(file, {
    arrayBuffer: () => Promise.resolve(Uint8Array.from(bytes as Uint8Array).buffer),
  })
}
