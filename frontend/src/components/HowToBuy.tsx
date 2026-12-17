import { useEffect, useState } from 'react'
import type { Salon } from '../api'
import { WhatsAppIcon } from './Icons'
import { waUrl } from './SalonHeader'

type Config = { terms: number[]; min_down_payment_percent: number }

const STEPS = [
  ['Выберите авто', 'В каталоге — машины в наличии, в пути и под заказ. На странице авто сразу виден платёж.'],
  ['Оставьте заявку', 'Вход по номеру телефона, без паролей. Документы загружаются с телефона.'],
  ['Подтвердите договор', 'Прочитайте его в личном кабинете и подтвердите галочкой. Подпись — в офисе.'],
  ['Заберите ключи', 'Оплата и передача автомобиля — в офисе салона.'],
]

/** «Как купить» и частые вопросы. Условия мурабахи берутся из настроек панели. */
export default function HowToBuy({ salon }: { salon: Salon }) {
  const [cfg, setCfg] = useState<Config | null>(null)
  useEffect(() => {
    fetch('/api/murabaha/config/').then((r) => (r.ok ? r.json() : null)).then(setCfg).catch(() => {})
  }, [])

  const terms = cfg?.terms.length ? `Срок — ${cfg.terms.join(', ')} мес., первый взнос — от ${cfg.min_down_payment_percent}%. ` : ''
  const faq = [
    ['Что такое мурабаха?', `Это покупка в рассрочку без процентов. Салон заранее называет фиксированную наценку, и она не меняется до конца срока. ${terms}Точный платёж посчитает калькулятор на странице автомобиля.`],
    ['Можно купить без рассрочки?', 'Да. На странице автомобиля нажмите «Купить сразу»: вы платите цену автомобиля целиком, без наценки за рассрочку.'],
    ['Какие документы нужны?', 'Точный список появится в личном кабинете после заявки. При покупке сразу он короче, чем при мурабахе.'],
    ['Где проходит оплата?', 'Только в офисе салона. На сайте мы не просим данные карты и не принимаем платежи.'],
  ]

  return (
    <section className="container section how" id="how">
      <h2 className="section-title">Как купить</h2>
      <ol className="how-steps">
        {STEPS.map(([t, d], i) => <li key={t}><i>{i + 1}</i><b>{t}</b><p>{d}</p></li>)}
      </ol>
      <div className="faq">
        <div className="faq-head">
          <h2>Частые вопросы</h2>
          <p className="muted">Не нашли ответ? Напишите нам.</p>
          {salon.whatsapp && <a className="btn btn-green" href={waUrl(salon)} target="_blank" rel="noreferrer"><WhatsAppIcon /> WhatsApp</a>}
        </div>
        <div className="faq-list">
          {faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </div>
    </section>
  )
}
