import { overall } from './career'
import { el, make, robotImage } from './catalog'
import { kits, paints, patterns } from './looks'
import type { Player } from './player'
import { guestDesigns, lookOf, profile, save } from './profile'
import { roster } from './robot'
import { modeInfo } from './rules'

function scoreboard(player: Player) {
  const career = player.career
  const { played, wins, knockouts } = overall(career)
  const numbers = el('career-numbers')
  numbers.replaceChildren()
  for (const [title, value] of [['Wins', wins], ['Played', played], ['Win rate', played ? Math.round(wins / played * 100) + '%' : '—'], ['KOs', knockouts]]) {
    const stat = make('div')
    stat.append(make('strong', '', String(value)), make('span', '', String(title)))
    numbers.append(stat)
  }
  const stats = el('categories')
  stats.replaceChildren()
  for (const key of ['computer', 'friends'] as const) {
    const { played, wins, draws } = career[key]
    const box = make('div', key)
    box.append(make('h3', '', key === 'computer' ? 'Computer' : 'Friends'),
      make('b', '', wins + (wins === 1 ? ' win' : ' wins')),
      make('span', '', played + ' played · ' + (played - wins - draws) + ' lost · ' + draws + ' drawn'))
    const bar = make('div')
    bar.style.width = (played ? 100 * wins / played : 0) + '%'
    box.append(bar)
    stats.append(box)
  }
  const list = el('fight-list')
  list.replaceChildren()
  if (!career.recent.length) list.append(make('p', '', 'Finish your first fight to see it here.'))
  for (const f of career.recent) {
    const row = make('div')
    const name = make('div', '', f.model + ' · ' + f.arena)
    name.append(make('small', '', (f.category === 'friends' ? 'Friends' : 'Computer') + ' / ' + (modeInfo[f.mode]?.name ?? 'Battle')))
    row.append(make('b', f.outcome, f.outcome), name, make('span', '', f.knockouts + ' KO'))
    list.append(row)
  }
}

function bots(equip: () => void, signedIn: boolean) {
  const grid = el('saved-bots')
  grid.replaceChildren()
  const copy = el('copy-designs') as HTMLButtonElement
  copy.hidden = !signedIn || !roster.some(model => guestDesigns()[model] && !profile.looks[model])
  copy.onclick = () => {
    profile.looks = { ...guestDesigns(), ...profile.looks }
    save()
    bots(equip, signedIn)
  }
  for (const model of roster) {
    const button = make('button')
    const look = lookOf(model)
    const img = make('img')
    img.src = robotImage(model)
    img.alt = ''
    const title = make('b', '', model)
    const info = make('span', '', profile.looks[model] ? '#' + look.number + ' · ' + paints[look.paint][0] : 'Stock')
    info.append(make('small', '', patterns[look.pattern] + ' · ' + kits[look.kit].name))
    title.append(info)
    button.style.setProperty('--paint', paints[look.paint][1] || '#ffba0b')
    button.setAttribute('aria-pressed', String(model === profile.model))
    button.append(img, title)
    button.onclick = () => { profile.model = model; save(); equip() }
    grid.append(button)
  }
}

export function accountPanel(player: Player, reload: (customize?: boolean) => void) {
  const panel = el('account') as HTMLDialogElement
  const input = (id: string) => el(id) as HTMLInputElement
  const driver = input('profile-name'), mail = input('account-mail'), pass = input('account-pass')
  const message = el('account-message')
  const form = el('cloud-form') as HTMLFormElement
  const callbackURL = location.origin + location.pathname
  const link = new URL(location.href)
  const token = link.searchParams.get('token')
  let busy = false
  let mode: 'login' | 'register' | 'reset' = token ? 'reset' : 'login'
  const tabs = ['career', 'garage', 'account']
  function select(tab: string) {
    for (const name of tabs) {
      el(name + '-tab').setAttribute('aria-pressed', String(name === tab))
      el(name + '-pane').hidden = name !== tab
    }
    if (tab === 'garage') bots(() => { panel.close(); reload(true) }, !!player.user)
    panel.scrollTop = 0
  }
  for (const tab of tabs) el(tab + '-tab').onclick = () => select(tab)

  function authForm() {
    const reset = mode === 'reset', register = mode === 'register'
    mail.parentElement!.hidden = mail.disabled = reset
    pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password'
    el('confirm-account').textContent = reset ? 'Set new password' : register ? 'Create account' : 'Sign in'
    el('switch-form').textContent = mode === 'login' ? 'Create account' : 'Back to sign in'
    el('forgot').hidden = el('resend').hidden = reset
    el('cloud-intro').textContent = reset ? 'Choose a new password for your driver account.'
      : register ? 'Use your driver name above. Verify your email to start a new career. Copy guest designs later in My bots.'
      : 'Keep your career and bots across devices. Guest results stay on this device.'
    pass.value = ''
  }
  player.update = () => {
    const user = player.user
    const wins = overall(player.career).wins
    const label = wins + (wins === 1 ? ' win' : ' wins')
    el('card-wins').textContent = user ? profile.name + ' · ' + label : wins ? label : player.cloud ? 'Sign in' : 'Guest'
    el('driver-card').classList.toggle('connected', !!user)
    el('account-title').textContent = profile.name
    el('storage').textContent = player.status || (user ? 'Cloud saves on' : 'Guest · Saved in this browser')
    el('account-tab').textContent = user || !player.cloud ? 'Account' : 'Sign in'
    el('signed-in').hidden = !user
    el('account-email').textContent = user?.email ?? ''
    form.hidden = !player.cloud || (!!user && mode !== 'reset')
    el('guest-only').hidden = player.cloud
    if (panel.open) scoreboard(player)
  }
  function open(tab: string) {
    driver.value = profile.name
    message.textContent = ''
    panel.showModal()
    select(tab)
    player.update()
    if (player.user) void player.flush(true)
  }
  el('driver-card').onclick = () => open('career')
  el('account-close').onclick = () => panel.close()
  panel.oncancel = e => { if (busy) e.preventDefault() }
  panel.onclose = () => {
    pass.value = mail.value = ''
    if (mode === 'reset') { mode = 'login'; authForm() }
  }
  el('driver-form').onsubmit = e => {
    e.preventDefault()
    const name = driver.value.replace(/\s+/g, ' ').trim().slice(0, 14)
    if (!name) { message.textContent = 'Enter a driver name.'; return }
    driver.value = profile.name = name
    save()
    message.textContent = 'Name saved.'
  }
  el('switch-form').onclick = () => {
    mode = mode === 'login' ? 'register' : 'login'
    authForm()
    message.textContent = ''
  }
  const run = async (task: () => Promise<void>) => {
    if (busy) return
    busy = true
    const buttons = panel.querySelectorAll('button')
    buttons.forEach(button => button.disabled = true)
    message.textContent = 'Connecting…'
    try {
      await task()
    } catch (error) {
      message.textContent = (error as Error)?.message?.slice(0, 160) || 'Cloud unavailable. Please try again.'
    } finally {
      buttons.forEach(button => button.disabled = false)
      busy = false
    }
  }
  el('sync').onclick = () => void run(async () => {
    await player.sync()
    driver.value = profile.name
    reload()
    message.textContent = player.status || 'Career and bots up to date.'
  })
  function switched() {
    driver.value = profile.name
    message.textContent = ''
    mode = 'login'
    authForm()
    mail.value = ''
    el('saved-bots').replaceChildren()
    reload()
    player.update()
    select('career')
  }
  el('sign-out').onclick = () => void run(async () => { await player.signOut(); switched() })
  const check = <T extends { error: unknown }>(result: T) => {
    if (result.error) throw result.error
    return result
  }
  const auth = () => {
    if (!player.client) throw new Error('Cloud unavailable. Reconnect and reload the page.')
    return player.client.auth
  }
  for (const action of ['forgot', 'resend']) el(action).onclick = () => {
    if (!mail.reportValidity()) return
    const email = mail.value.trim()
    void run(async () => {
      if (action === 'forgot') check(await auth().requestPasswordReset({ email, redirectTo: callbackURL }))
      else check(await auth().resendVerificationEmail({ email, callbackURL }))
      message.textContent = 'If eligible, check your inbox for the link.'
    })
  }
  form.onsubmit = e => {
    e.preventDefault()
    const email = mail.value.trim(), password = pass.value
    void run(async () => {
      if (mode === 'reset' && token) {
        check(await auth().resetPassword({ token, newPassword: password }))
        mode = 'login'
        authForm()
        player.update()
        message.textContent = 'Password changed. Sign in to continue.'
        return
      }
      const name = driver.value.trim() || profile.name
      const response = mode === 'register'
        ? await auth().signUp.email({ email, password, name, callbackURL })
        : await auth().signIn.email({ email, password })
      const session = check(response).data?.session
      if (!session) {
        message.textContent = 'Check your email to verify your account, then sign in.'
        mode = 'login'
        authForm()
        return
      }
      await player.activate(session.user)
      switched()
    })
  }
  authForm()
  player.update()
  if (token && player.cloud) {
    link.searchParams.delete('token')
    history.replaceState(null, '', link)
    open('account')
  }
}
