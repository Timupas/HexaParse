interface StarIconProps {
  className?: string
  size?: number
}

export function StarIcon({ className = '', size = 16 }: StarIconProps) {
  // TODO: ВСТАВЬ СЮДА РЕАЛЬНЫЙ SVG ЗВЕЗДЫ TELEGRAM
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m12 2.8 2.8 5.67 6.26.91-4.53 4.42 1.07 6.24L12 17.1l-5.6 2.94 1.07-6.24L2.94 9.38l6.26-.91L12 2.8Z" fill="currentColor" />
    </svg>
  )
}
