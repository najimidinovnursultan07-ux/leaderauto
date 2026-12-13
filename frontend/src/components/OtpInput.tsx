import { useEffect, useRef } from 'react'

/** Шесть ячеек для кода из SMS: автопереход, вставка целиком, Backspace назад, автозаполнение iOS/Android. */
export default function OtpInput({ value, onChange, onComplete, autoFocus, disabled }: {
  value: string
  onChange: (v: string) => void
  onComplete?: (v: string) => void
  autoFocus?: boolean
  disabled?: boolean
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '')

  useEffect(() => { if (autoFocus) refs.current[0]?.focus() }, [autoFocus])

  const set = (v: string) => {
    const clean = v.replace(/\D/g, '').slice(0, 6)
    onChange(clean)
    refs.current[Math.min(clean.length, 5)]?.focus()
    if (clean.length === 6) onComplete?.(clean)
  }

  return (
    <div className="otp" role="group" aria-label="Код из SMS">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el }}
          className={`otp-cell ${d ? 'filled' : ''}`}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Цифра ${i + 1}`}
          maxLength={i === 0 ? 6 : 1}
          value={d}
          disabled={disabled}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '')
            if (v.length > 1) return set(v) // вставка или автозаполнение
            set(value.slice(0, i) + v + value.slice(i + 1))
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !d && i > 0) {
              e.preventDefault()
              onChange(value.slice(0, i - 1))
              refs.current[i - 1]?.focus()
            }
          }}
          onPaste={(e) => { e.preventDefault(); set(e.clipboardData.getData('text')) }}
        />
      ))}
    </div>
  )
}
