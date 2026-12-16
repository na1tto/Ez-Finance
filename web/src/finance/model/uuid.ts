// UUID v5 (RFC 4122, SHA-1) via Web Crypto. Identifica lançamentos importados de forma determinística.
export const importNamespace = '0f3c5a2e-8d4b-4c1a-9e7f-6b2d1a0c9e84'

function namespaceBytes(namespace: string) {
  const hex = namespace.replaceAll('-', '')
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new RangeError('namespace UUID inválido')
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16))
}

export async function uuidV5(namespace: string, name: string) {
  const data = new Uint8Array([...namespaceBytes(namespace), ...new TextEncoder().encode(name)])
  const view = new DataView(await crypto.subtle.digest('SHA-1', data), 0, 16)
  view.setUint8(6, (view.getUint8(6) & 0x0f) | 0x50)
  view.setUint8(8, (view.getUint8(8) & 0x3f) | 0x80)
  const hex = Array.from({ length: 16 }, (_, i) => view.getUint8(i).toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
