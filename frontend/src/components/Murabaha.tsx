import { useEffect, useState } from 'react'
import { usd } from '../api'

export type MurabahaResult = { markup: number; total: number; monthly: number }
type Config = { terms: number[]; min_down_payment_percent: number }

/** Срок, взнос и расчёт мурабахи: общая логика страницы автомобиля и оформления заявки. */
export function useMurabaha(price: number | undefined, initial?: { term: number; down: number }) {
  const [cfg, setCfg] = useState<Config | null>(null)
  const [term, setTerm] = useState(initial?.term || 12)
  const [down, setDown] = useState(initial?.down || 0)
  const [answer, setAnswer] = useState<{ key: string; res: MurabahaResult | null; err: string } | null>(null)
  const minDown = cfg && price ? Math.ceil((price * cfg.min_down_payment_percent) / 100) : 0
  const key = `${price}/${term}/${down}`

  useEffect(() => {
    if (!price) return
    fetch('/api/murabaha/config/').then((r) => r.json()).then((c: Config) => {
      setCfg(c)
      setTerm((t) => (c.terms.includes(t) ? t : c.terms.includes(12) ? 12 : c.terms[0]))
      const min = Math.ceil((price * c.min_down_payment_percent) / 100)
      setDown((d) => (d >= min && d < price ? d : min))
    }).catch(() => setAnswer({ key: '', res: null, err: 'Не удалось загрузить условия рассрочки. Обновите страницу.' }))
  }, [price])

  useEffect(() => {
    if (!cfg || !price) return
    let stale = false
    const t = setTimeout(() => {
      fetch('/api/murabaha/calculate/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ price, down_payment: down, term_months: term }),
      }).then(async (r) => {
        const d = await r.json()
        if (!stale) setAnswer(r.ok ? { key, res: d, err: '' } : { key, res: null, err: Object.values(d).flat().join(' ') })
      }).catch(() => { if (!stale) setAnswer({ key, res: null, err: 'Нет связи с сервером. Расчёт не обновился.' }) })
    }, 250)
    return () => { stale = true; clearTimeout(t) }
  }, [cfg, price, down, term, key])

  return {
    cfg, term, setTerm, down, setDown, minDown,
    res: answer?.res ?? null, err: answer?.err ?? '',
    ready: !!answer?.res && answer.key === key, // расчёт соответствует выбранным условиям
  }
}

/** Выбор срока и первого взноса. */
export function MurabahaFields({ price, m }: { price: number; m: ReturnType<typeof useMurabaha> }) {
  const { cfg, term, setTerm, down, setDown, minDown } = m
  if (!cfg) return null
  const percent = Math.round((down / price) * 100)
  return (
    <>
      <div className="term-label">Срок
        <div className="term-row">
          {cfg.terms.map((t) => (
            <button type="button" key={t} aria-pressed={t === term} className={`term ${t === term ? 'active' : ''}`} onClick={() => setTerm(t)}>{t} мес</button>
          ))}
        </div>
      </div>
      <div className="down">
        <div className="down-head"><span>Первый взнос</span><b>{usd(down)} <small>· {percent}%</small></b></div>
        <input type="range" min={minDown} max={Math.round(price * 0.9)} step={100} value={down} aria-label="Первый взнос"
          onChange={(e) => setDown(Math.max(minDown, Number(e.target.value)))} />
        <div className="down-chips">
          {[cfg.min_down_payment_percent, 40, 50, 70].filter((v, i, a) => v >= cfg.min_down_payment_percent && a.indexOf(v) === i).map((pc) => (
            <button type="button" key={pc} className={percent === pc ? 'on' : ''} onClick={() => setDown(Math.ceil((price * pc) / 100))}>{pc}%</button>
          ))}
          <input type="number" inputMode="numeric" value={down || ''} min={minDown} max={price} onChange={(e) => setDown(Math.round(Number(e.target.value)))} aria-label="Сумма взноса" />
        </div>
      </div>
    </>
  )
}
