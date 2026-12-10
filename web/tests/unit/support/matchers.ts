import { expect } from 'vitest'

// Os matchers assimétricos do Vitest são tipados como `any`; aqui viram `unknown` para não
// espalhar valores inseguros nas asserções.
export const containing = (text: string): unknown => expect.stringContaining(text)
export const including = (shape: object): unknown => expect.objectContaining(shape)
