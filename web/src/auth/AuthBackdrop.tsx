const spark = 'M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3z'
const star =
  'M12 1l2.5 5.5L20 5l-1.5 5.5L24 13l-5.5 2.5L20 21l-5.5-1.5L12 24l-2.5-4.5L4 21l1.5-5.5L0 13l5.5-2.5L4 5l5.5 1.5z'
const asterisk =
  'M11 2h2v7.6l5.4-5.4 1.4 1.4-5.4 5.4H22v2h-7.6l5.4 5.4-1.4 1.4-5.4-5.4V22h-2v-7.6l-5.4 5.4-1.4-1.4L9.6 13H2v-2h7.6L4.2 5.6l1.4-1.4L11 9.6z'

// Abaixo de 1024 px só os dois do canto superior aparecem: os outros ficariam atrás do cartão.
const shapes = [
  { path: star, look: 'end-4 top-4 size-7 text-(--art-highlight) sm:end-12 sm:top-12', motion: 'auth-spin' },
  { path: spark, look: 'end-12 top-14 size-3.5 text-(--art-accent) sm:end-14 sm:top-24', motion: 'auth-pulse' },
  { path: spark, look: 'hidden lg:block start-16 top-14 size-5 text-(--art-accent)', motion: 'auth-pulse' },
  { path: spark, look: 'hidden lg:block start-[28%] top-16 size-3.5 text-(--art-highlight)', motion: 'auth-float' },
  { path: star, look: 'hidden lg:block start-12 top-[40%] size-6 text-(--art-highlight)', motion: 'auth-spin' },
  { path: spark, look: 'hidden lg:block start-20 bottom-24 size-5 text-(--art-strong)', motion: 'auth-float' },
  { path: spark, look: 'hidden lg:block start-12 bottom-32 size-3.5 text-(--art-soft)', motion: 'auth-pulse' },
  { path: asterisk, look: 'hidden lg:block start-[22%] bottom-10 size-5 text-(--art-accent)', motion: 'auth-spin' },
  { path: spark, look: 'hidden lg:block end-[24%] top-24 size-4 text-(--art-accent)', motion: 'auth-pulse' },
  { path: star, look: 'hidden lg:block end-[16%] top-[34%] size-5 text-(--art-soft)', motion: 'auth-spin' },
  { path: spark, look: 'hidden lg:block end-8 top-[54%] size-5 text-(--art-highlight)', motion: 'auth-float' },
  { path: asterisk, look: 'hidden lg:block end-[26%] bottom-6 size-6 text-(--art-strong)', motion: 'auth-spin' },
]

// Acréscimos em lilás da nova identidade; as 12 formas originais acima não mudam.
const lilacShapes = [
  { path: star, look: 'hidden lg:block start-[20%] top-[27%] size-[30px] text-(--art-lilac)', motion: 'auth-spin' },
  {
    path: spark,
    look: 'hidden lg:block end-[21%] top-[60%] size-[24px] text-(--art-lilac-strong)',
    motion: 'auth-float',
  },
  {
    path: asterisk,
    look: 'hidden lg:block start-[8%] top-[64%] size-[22px] text-(--art-lilac)',
    motion: 'auth-spin',
  },
  { path: spark, look: 'hidden lg:block end-[7%] top-[27%] size-[18px] text-(--art-lilac)', motion: 'auth-pulse' },
  {
    path: star,
    look: 'hidden lg:block start-[12%] top-[19%] size-[18px] text-(--art-lilac-soft)',
    motion: 'auth-spin',
  },
  { path: star, look: 'lg:hidden start-[20px] top-[22px] size-[24px] text-(--art-lilac)', motion: 'auth-spin' },
  {
    path: spark,
    look: 'lg:hidden [@media(max-height:600px)]:hidden start-[52px] top-[54px] size-[14px] text-(--art-lilac-strong)',
    motion: 'auth-pulse',
  },
]

// Fundo decorativo da entrada: brilhos em movimento lento e a onda do canto, sempre parada.
export function AuthBackdrop() {
  return (
    <div className="auth-backdrop pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
      {shapes.map(({ path, look, motion }) => (
        <svg key={look} className={`absolute ${look} ${motion}`} viewBox="0 0 24 24" fill="currentColor">
          <path d={path} />
        </svg>
      ))}
      {lilacShapes.map(({ path, look, motion }) => (
        <svg key={look} className={`absolute ${look} ${motion}`} viewBox="0 0 24 24" fill="currentColor">
          <path d={path} />
        </svg>
      ))}
      <div className="auth-wave absolute end-0 bottom-0 size-24 sm:size-56">
        <div className="absolute start-0 top-0 size-[125%] rounded-full bg-(--art-accent) opacity-25" />
        <div className="absolute end-0 bottom-0 size-[97%] rounded-tl-full bg-(--art-lilac-band)" />
        <div className="absolute end-0 bottom-0 size-[86%] rounded-tl-full bg-(--art-accent)" />
        <div className="absolute end-0 bottom-0 size-[61%] rounded-tl-full bg-(--art-strong)" />
        <div className="absolute start-[43%] top-[43%] size-[7%] rounded-full bg-(--art-highlight)" />
      </div>
    </div>
  )
}
