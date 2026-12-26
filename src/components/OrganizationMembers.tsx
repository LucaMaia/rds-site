import { useEffect, useState } from 'react'
import { ChevronDown, KeyRound, Trash2, UserPlus, UsersRound } from 'lucide-react'
import {
  assignableRoles, changeMemberRole, createMember, listMembers, removeMember, roleDescriptions, roleNames,
  type OrganizationMember, type OrganizationRole,
} from '../lib/organization'

const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

/** Quem acessa o painel: lista, troca de papel, remoção e cadastro de conta nova. O banco confere cada permissão. */
export function OrganizationMembers({ myRole, canManage }: { myRole: OrganizationRole; canManage: boolean }) {
  const [members, setMembers] = useState<OrganizationMember[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [form, setForm] = useState({ nome: '', login: '', senha: '', papel: 'corretor' as OrganizationRole })
  const roles = assignableRoles(myRole)

  async function load() {
    try {
      const list = await listMembers()
      if (list) setMembers(list); else setUnavailable(true)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível carregar a equipe.') }
  }
  useEffect(() => { void load() }, [])

  async function run(key: string, action: () => Promise<void>, done: string) {
    setBusy(key); setError(''); setNotice('')
    try { await action(); setNotice(done); await load() } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível concluir.') } finally { setBusy(null) }
  }

  function remove(member: OrganizationMember) {
    if (!window.confirm(`Remover ${member.nome} da equipe? A pessoa perde o acesso ao painel na hora. Imóveis e registros feitos por ela continuam.`)) return
    void run(member.user_id, () => removeMember(member.user_id), `${member.nome} foi removido(a) da equipe.`)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    void run('novo', async () => {
      await createMember(form)
      setForm({ nome: '', login: '', senha: '', papel: form.papel })
    }, `Acesso criado. Entregue à pessoa o usuário "${form.login.trim().toLowerCase()}" e a senha definida.`)
  }

  if (unavailable) return null
  if (error && !members) return <div className="admin-alert error-alert" role="alert">{error}</div>
  if (!members) return null
  return <details className="admin-panel settings-form settings-accordion org-members" open>
    <summary className="panel-heading"><div><h2><UsersRound size={18} /> Usuários e acessos</h2><p>Quem entra no painel e o que cada um pode fazer. Captadores e corretores dos anúncios ficam em outra tela.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
    <div className="settings-accordion-body">
      <ul className="org-member-list">
        {members.map((member) => {
          const editable = canManage && !member.eu && roles.includes(member.papel)
          return <li key={member.user_id} className="org-member">
            <span className="user-avatar" aria-hidden="true">{member.nome.slice(0, 1).toUpperCase()}</span>
            <div className="org-member-info">
              <strong>{member.nome}{member.eu && <small> (você)</small>}</strong>
              <span>{member.login} · {member.ultimo_acesso ? `último acesso ${dateFormat.format(new Date(member.ultimo_acesso))}` : 'ainda não entrou'}</span>
            </div>
            {editable
              ? <select aria-label={`Papel de ${member.nome}`} value={member.papel} disabled={busy !== null} onChange={(event) => void run(member.user_id, () => changeMemberRole(member.user_id, event.target.value as OrganizationRole), `Papel de ${member.nome} alterado para ${roleNames[event.target.value as OrganizationRole].toLowerCase()}.`)}>
                  {roles.map((role) => <option key={role} value={role}>{roleNames[role]}</option>)}
                </select>
              : <span className="org-member-role">{roleNames[member.papel]}</span>}
            {editable && <button type="button" className="icon-button danger" aria-label={`Remover ${member.nome}`} title="Remover da equipe" disabled={busy !== null} onClick={() => remove(member)}><Trash2 size={16} /></button>}
          </li>
        })}
      </ul>
      {canManage && <form className="org-member-form" onSubmit={submit}>
        <h3><UserPlus size={16} /> Dar acesso a uma pessoa</h3>
        <div className="admin-form-grid">
          <label className="admin-field">Nome<input required maxLength={80} value={form.nome} onChange={(event) => setForm({ ...form, nome: event.target.value })} /></label>
          <label className="admin-field">Usuário ou e-mail<input required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="ex.: joana" value={form.login} onChange={(event) => setForm({ ...form, login: event.target.value })} /></label>
          <label className="admin-field">Senha inicial<input required type="password" autoComplete="new-password" minLength={8} maxLength={72} placeholder="Mínimo 8 caracteres" value={form.senha} onChange={(event) => setForm({ ...form, senha: event.target.value })} /></label>
          <label className="admin-field">Papel<select value={form.papel} onChange={(event) => setForm({ ...form, papel: event.target.value as OrganizationRole })}>
            {roles.map((role) => <option key={role} value={role}>{roleNames[role]} · {roleDescriptions[role]}</option>)}
          </select></label>
        </div>
        <div className="settings-submit"><button className="button button-dark" disabled={busy !== null}><KeyRound size={15} />{busy === 'novo' ? 'Criando acesso...' : 'Criar acesso'}</button></div>
      </form>}
      {error && <div className="admin-alert error-alert" role="alert">{error}</div>}
      {notice && <div className="admin-alert success-alert" role="status">{notice}</div>}
    </div>
  </details>
}
