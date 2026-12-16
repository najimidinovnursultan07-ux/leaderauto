import { useState } from 'react'
import { useMe } from '../AdminApp'
import { dt, panel, PanelError, useLoad, type Role } from '../lib'
import { Badge, Card, Empty, Field, Icon, Modal, PageHead, Spinner, Toggle, useUi } from '../ui'

type StaffRow = {
  id: number; username: string; full_name: string; role: Role | ''; role_label: string; is_active: boolean
  phone: string; whatsapp: string; telegram_chat_id: string; accepts_applications: boolean; open_applications: number; last_login: string | null
}
const ROLES: { key: Role; label: string; text: string }[] = [
  { key: 'manager', label: 'Менеджер продаж', text: 'Ведёт свои заявки: документы, одобрение, договор' },
  { key: 'content', label: 'Контент-менеджер', text: 'Автомобили, рилсы, профиль салона' },
  { key: 'admin', label: 'Администратор', text: 'Полный доступ, сотрудники и настройки' },
]
const TONE: Record<string, string> = { admin: 'gold', content: 'blue', manager: 'green' }

export default function Staff() {
  const me = useMe()
  const { data, reload, error } = useLoad<StaffRow[]>('staff/')
  const [edit, setEdit] = useState<Partial<StaffRow> | null>(null)

  return (
    <>
      <PageHead title="Сотрудники" sub="Доступ в панель управления и распределение заявок">
        <button className="a-btn primary" onClick={() => setEdit({ role: 'manager', is_active: true, accepts_applications: true })}><Icon name="plus" size={18} /> Добавить сотрудника</button>
      </PageHead>
      {error && <p className="a-form-error">{error}</p>}
      {!data ? <Spinner /> : data.length === 0 ? <Empty icon="users" title="Сотрудников нет" /> : (
        <Card pad={false}>
          <div className="a-table-wrap">
            <table className="a-table clickable cards">
              <thead><tr><th>Сотрудник</th><th>Роль</th><th>Заявки</th><th>Последний вход</th><th /></tr></thead>
              <tbody>
                {data.map((u) => (
                  <tr key={u.id} onClick={() => setEdit(u)} className={u.is_active ? '' : 'off'}>
                    <td><b>{u.full_name || u.username}{u.id === me.id && <span className="a-muted"> (вы)</span>}</b><small>{u.username}{u.phone && ` · ${u.phone}`}</small></td>
                    <td data-l="Роль"><Badge tone={TONE[u.role] ?? 'gray'}>{u.role_label}</Badge>{!u.is_active && <Badge tone="red">отключён</Badge>}</td>
                    <td data-l="Заявки">{u.role === 'manager' ? <><span>{u.open_applications} в работе</span>{!u.accepts_applications && <small>не принимает новые</small>}</> : <span className="a-muted">—</span>}</td>
                    <td className="a-nowrap" data-l="Был в панели">{u.last_login ? <span>{dt(u.last_login)}</span> : <span className="a-muted">не входил</span>}</td>
                    <td className="r t-hide"><Icon name="edit" size={18} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <p className="a-muted small a-note">Новые заявки автоматически получает менеджер с наименьшим числом открытых заявок среди тех, кто «принимает заявки».</p>
      {edit && <StaffForm u={edit} self={edit.id === me.id} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </>
  )
}

function StaffForm({ u, self, onClose, onSaved }: { u: Partial<StaffRow>; self: boolean; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi()
  const [v, setV] = useState<Partial<StaffRow> & { password?: string }>({ ...u, password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: string, x: unknown) => { setV({ ...v, [k]: x }); setErrors({ ...errors, [k]: '' }) }

  const save = async () => {
    setBusy(true); setErrors({})
    const body: Record<string, unknown> = {
      username: v.username, full_name: v.full_name, role: v.role, is_active: v.is_active,
      phone: v.phone ?? '', whatsapp: v.whatsapp ?? '', telegram_chat_id: v.telegram_chat_id ?? '', accepts_applications: v.accepts_applications ?? true,
    }
    if (v.password) body.password = v.password
    try {
      await panel(u.id ? `staff/${u.id}/` : 'staff/', { method: u.id ? 'PATCH' : 'POST', body })
      toast(u.id ? 'Сохранено' : 'Сотрудник добавлен. Передайте ему логин и пароль лично.'); onSaved()
    } catch (e) {
      if (e instanceof PanelError) setErrors(e.fields)
      toast((e as Error).message, 'error')
    } finally { setBusy(false) }
  }

  return (
    <Modal title={u.id ? v.full_name || v.username : 'Новый сотрудник'} onClose={onClose} footer={<>
      <button className="a-btn ghost" onClick={onClose}>Отмена</button>
      <button className="a-btn primary" disabled={busy} onClick={save}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
    </>}>
      <div className="a-form-grid">
        <Field label="Имя и фамилия" error={errors.full_name}><input autoFocus value={v.full_name ?? ''} onChange={(e) => set('full_name', e.target.value)} /></Field>
        <Field label="Логин" error={errors.username}><input value={v.username ?? ''} autoComplete="off" onChange={(e) => set('username', e.target.value.trim())} /></Field>
        <Field label={u.id ? 'Новый пароль' : 'Пароль'} error={errors.password} hint={u.id ? 'Оставьте пустым, чтобы не менять' : 'Не короче 8 символов'} wide>
          <input type="password" autoComplete="new-password" value={v.password ?? ''} onChange={(e) => set('password', e.target.value)} />
        </Field>
        <div className="a-field wide">
          <span className="a-label">Роль</span>
          <div className="a-roles">
            {ROLES.map((r) => (
              <button type="button" key={r.key} disabled={self} className={v.role === r.key ? 'active' : ''} onClick={() => set('role', r.key)}>
                <b>{r.label}</b><small>{r.text}</small>
              </button>
            ))}
          </div>
          {self && <span className="a-hint">Свою роль изменить нельзя.</span>}
        </div>
        {v.role === 'manager' && <>
          <Field label="Телефон" error={errors.phone} hint="Клиент увидит его в кабинете"><input type="tel" value={v.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="WhatsApp" error={errors.whatsapp}><input value={v.whatsapp ?? ''} onChange={(e) => set('whatsapp', e.target.value)} /></Field>
          <Field label="Telegram chat id" hint="Для уведомлений о новых заявках" wide><input value={v.telegram_chat_id ?? ''} onChange={(e) => set('telegram_chat_id', e.target.value)} /></Field>
          <div className="wide"><Toggle checked={v.accepts_applications ?? true} onChange={(x) => set('accepts_applications', x)} label="Принимает новые заявки" hint="Выключите на время отпуска" /></div>
        </>}
        {!self && u.id && <div className="wide"><Toggle checked={v.is_active ?? true} onChange={(x) => set('is_active', x)} label="Доступ в панель открыт" hint="Отключённый сотрудник не сможет войти" /></div>}
      </div>
    </Modal>
  )
}
