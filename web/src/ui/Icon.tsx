const iconPaths = {
  wallet: 'M3.5 7.5h17v12h-17zM3.5 7.5 15.5 4v3.5M20.5 11.5h-5v4h5',
  planning: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 12V3m0 9 6.5 6.2',
  analytics: 'M5 13h3.5v7H5zM15.5 9H19v11h-3.5zM10.3 4h3.5v16h-3.5z',
  transactions: 'M5 4h14v16H5zM8.5 9h7m-7 3.5h7m-7 3.5h4',
  settings:
    'M4 7h5.5m5 0H20M4 17h2m5 0h9M12 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8.5 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M6 18 18 6',
  check: 'm5 12 5 5L20 7',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm9 6 6 6-6 6',
  chevronLeft: 'm15 6-6 6 6 6',
  chevronDown: 'm6 9 6 6 6-6',
  arrowUp: 'M7 17 17 7M7 7h10v10',
  arrowDown: 'M7 7l10 10M7 17h10V7',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeOff:
    'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4.5 4.5l15 15',
  trash: 'M4.5 7.5h15M9.5 7V4.5h5V7M6.2 7.5l1 12.5h9.6l1-12.5M10.3 11v5.5m3.4-5.5v5.5',
  mail: 'M3.5 6h17v12.5h-17zM4 6.5l8 6.5 8-6.5',
  arrowIn: 'M17 7 7 17m0-8v8h8',
  list: 'M5 4h14v16H5zM8.5 9h7m-7 3.5h7m-7 3.5h4',
  file: 'M6 3h8l4.5 4.5V21H6zM14 3v4.5h4.5M12.2 17.5v-6m-2.7 2.5 2.7-2.7 2.7 2.7',
  offline: 'M7 18.5h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 10a4.3 4.3 0 0 0 1 8.5zM5 21 19 4',
} as const

const iconFills: Partial<Record<keyof typeof iconPaths, string>> = {
  wallet: 'M3.5 7.5h17v12h-17z',
  planning: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  analytics: 'M5 13h3.5v7H5zM15.5 9H19v11h-3.5z',
  transactions: 'M5 4h14v16H5z',
  file: 'M6 3h8l4.5 4.5V21H6z',
  settings: 'M9.5 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0zM6 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0z',
}

export type IconName = keyof typeof iconPaths

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  const fill = iconFills[name]
  return (
    <svg
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {fill ? <path d={fill} fill="currentColor" fillOpacity="0.22" stroke="none" /> : null}
      <path d={iconPaths[name]} />
    </svg>
  )
}
