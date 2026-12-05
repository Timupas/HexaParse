import { useState } from 'react'

interface BrandLogoProps {
  size?: number
  className?: string
}

export function BrandLogo({ size = 40, className = '' }: BrandLogoProps) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={`brand-logo ${className}`} style={{ width: size, height: size }}>
      {!failed ? (
        <img src="/img/logo.jpg" alt="HexaParse logo" onError={() => setFailed(true)} />
      ) : (
        <span aria-label="HexaParse">H</span>
      )}
    </div>
  )
}
