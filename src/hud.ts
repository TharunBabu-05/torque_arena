import { el, make } from './catalog'
import { ground, layouts, rectangular, type Venue } from './venue'
import { HALF, TOP_SPEED, type Drive, type Simulation } from './simulation'
import type { View } from './graphics/view'
import { seatColor, teams } from './looks'
import { goals, HILL_PERIOD, hillAt, isHill, modeInfo, respawns } from './rules'
import { HILL, type Combat } from './combat'
import type { Robot } from './robot'

const speed = el('speed')
const gear = el('gear')
const fill = el('fill')
const notice = el('notice')
const keys = document.querySelectorAll<HTMLElement>('.keys span.keyboard kbd')
const map = document.querySelector<HTMLCanvasElement>('#radar')!.getContext('2d')!
const compact = matchMedia('(pointer: coarse), (max-width: 820px)')
const marker = new Path2D('M0 -17 12 12 0 6 -12 12Z')
let expiry = 0

export function message(label: string) {
  notice.textContent = label
  notice.classList.add('visible')
  clearTimeout(expiry)
  expiry = window.setTimeout(() => notice.classList.remove('visible'), 1800)
}

function write(id: string, value: string) {
  const item = el(id)
  if (item.textContent !== value) item.textContent = value
}

interface Row { root: HTMLElement; bar: HTMLElement; value: HTMLElement; tag: HTMLElement; health: HTMLElement; shown: string }
let rows: Row[] = []
let noted = 0
let charged = false
let base: HTMLCanvasElement | undefined
let local = 0

const label = (bot: Robot, i: number) => i === local ? 'You' : bot.name || 'CPU'

// Build the roster and the name tags once, when the lineup changes.
export function prepare(sim: Simulation) {
  const robots = sim.combat?.robots ?? []
  local = sim.localIndex
  noted = 0
  charged = false
  base = chart(sim.venue, sim.combat?.rules.traps ?? false)
  el('feed').replaceChildren()
  rows = robots.map((bot, i) => {
    const root = make('li'), bar = make('i'), value = make('span'), track = make('div', 'bar')
    root.style.setProperty('--accent', seatColor(i, bot.team))
    track.append(bar)
    root.append(make('b', '', label(bot, i)), value, track)
    const tag = make('div', 'tag'), health = make('i')
    tag.style.setProperty('--accent', seatColor(i, bot.team))
    const gauge = make('div')
    gauge.append(health)
    tag.append(make('b', '', bot.name || bot.model), gauge)
    return { root, bar, value, tag, health, shown: '' }
  })
  el('others').replaceChildren(...(robots.length > 2 ? rows.map(r => r.root) : []))
  el('tags').replaceChildren(...rows.map(r => r.tag))
  rows.forEach(r => { r.tag.hidden = true })
}

// Draw the fixed parts of the overhead map ahead of time.
function chart(venue: Venue, traps: boolean) {
  const canvas = make('canvas')
  canvas.width = canvas.height = 300
  const ctx = canvas.getContext('2d')!
  const k = 137 / HALF
  ctx.translate(150, 150)
  const inks = { water: '#5ecce566', lava: '#ff6a1fb0', ice: '#bdeaff70', sand: '#d9a05a66', boost: '#d65bff9c',
    charge: '#45eaffb0', belt: '#37e1bb91' }
  for (const z of layouts[venue].zones) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(-137, -137, 274, 274)
    ctx.clip()
    ctx.translate(z.x * k, z.z * k)
    ctx.rotate(-z.yaw)
    ctx.fillStyle = inks[z.kind]
    ctx.beginPath()
    if (rectangular(z.kind)) ctx.rect(-z.rx * k, -z.rz * k, z.rx * 2 * k, z.rz * 2 * k)
    else ctx.ellipse(0, 0, z.rx * k, z.rz * k, 0, 0, Math.PI * 2)
    ctx.fill()
    if (rectangular(z.kind)) {
      ctx.beginPath()
      ctx.moveTo(-5, 3); ctx.lineTo(0, -4); ctx.lineTo(5, 3)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    ctx.restore()
  }
  ctx.lineWidth = 2
  ctx.strokeStyle = '#d6eaff22'
  ctx.beginPath()
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(50 * i, -150)
    ctx.lineTo(50 * i, 150)
    ctx.moveTo(-150, 50 * i)
    ctx.lineTo(150, 50 * i)
  }
  ctx.stroke()
  ctx.strokeStyle = '#d6eaff74'
  ctx.strokeRect(-137, -137, 274, 274)
  ctx.beginPath()
  ctx.arc(0, 0, HILL * k, 0, Math.PI * 2)
  ctx.strokeStyle = '#d6eaff22'
  ctx.stroke()
  ctx.fillStyle = '#9fb2c6'
  for (const s of layouts[venue].solids) {
    ctx.save()
    ctx.translate(s.x * k, s.z * k)
    ctx.rotate(-s.yaw)
    ctx.beginPath()
    if (s.shape === 'drum') ctx.arc(0, 0, s.w * k, 0, Math.PI * 2)
    else ctx.rect(-s.w * k, -s.d * k, s.w * 2 * k, s.d * 2 * k)
    ctx.fill()
    ctx.restore()
  }
  ctx.fillStyle = '#ff5b4c'
  if (traps) for (const t of layouts[venue].traps) ctx.fillRect(t.x * k - 5, t.z * k - 5, 10, 10)
  return canvas
}

export function telemetry(sim: Simulation, drive: Drive, view: View) {
  if (sim.combat) fightHud(sim.combat, view)
  const velocity = sim.speed
  const label = String(Math.round(velocity * 3.6)).padStart(2, '0')
  const state = drive.brake ? 'B' : drive.throttle > 0 ? 'D' : drive.throttle < 0 ? 'R' : 'N'
  if (speed.textContent !== label) speed.textContent = label
  if (gear.textContent !== state) gear.textContent = state
  fill.style.width = Math.min(100, (1 + Math.round(19 * velocity / TOP_SPEED)) * 5) + '%'
  // The touch layout hides the keyboard hints and overhead map.
  if (compact.matches) return
  const active = [drive.throttle > 0, drive.turn < 0, drive.throttle < 0, drive.turn > 0, drive.brake]
  keys.forEach((key, i) => key.classList.toggle('active', active[i]))

  map.clearRect(0, 0, 300, 300)
  if (base) map.drawImage(base, 0, 0)
  if (sim.combat && isHill(sim.combat.rules.mode)) {
    const { tick, rules: { mode } } = sim.combat
    const k = 137 / HALF
    for (const next of mode === 'moving' ? [true, false] : [false]) {
      const { x, z } = hillAt(mode, Math.max(1, tick) + (next ? HILL_PERIOD : 0))
      map.save()
      map.beginPath()
      map.arc(150 + x * k, 150 + z * k, HILL * k, 0, Math.PI * 2)
      if (next) map.setLineDash([5, 5])
      else { map.fillStyle = '#ffba0b38'; map.fill() }
      map.lineWidth = 3
      map.strokeStyle = next ? '#ffffffaa' : '#ffba0b'
      map.stroke()
      map.restore()
    }
  }
  view.actors.forEach(({ node, heading }, i) => {
    if (!node.visible) return
    map.save()
    map.translate(150 + node.position.x * 137 / HALF, 150 + node.position.z * 137 / HALF)
    map.rotate(-heading)
    const bot = sim.combat?.robots[i]
    if (i === 0 || bot) {
      if (i === view.watching) map.scale(1.35, 1.35)
      map.fillStyle = seatColor(i, bot?.team)
      map.fill(marker)
      map.lineWidth = i === view.watching ? 3 : 1.5
      map.strokeStyle = i === view.watching ? '#fff' : '#05090f'
      map.stroke(marker)
    } else {
      map.fillStyle = '#d8e3eb'
      map.fillRect(-5, -5, 10, 10)
    }
    map.restore()
  })
}

function clock(ticks: number) {
  const seconds = Math.ceil(ticks / 60)
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
}

function objective(match: Combat) {
  const { mode, goal } = match.rules
  const alive = match.robots.filter(b => !b.out)
  if (mode === 'teams') return teams.map((t, i) => t.name + ' ' + alive.filter(b => b.team === i).length).join('  ·  ')
  if (respawns(mode)) {
    const target = (isHill(mode) ? goals.hill : goals.deathmatch)[goal]
    const score = (b: Robot) => isHill(mode) ? Math.floor(b.hill + 1e-9) : b.kos
    const progress = score(match.robots[local]) + ' / ' + target
    if (mode === 'moving') {
      const tick = Math.max(1, match.tick)
      const remaining = Math.ceil((HILL_PERIOD - (tick - 1) % HILL_PERIOD) / 60)
      return progress + ' · ' + hillAt(mode, tick + HILL_PERIOD).name + ' in ' + remaining + 's'
    }
    return progress + '  ·  Best ' + Math.max(...match.robots.filter(b => !b.left).map(score))
  }
  return match.robots.length > 2 ? alive.length + ' of ' + match.robots.length + ' left' : modeInfo[mode].name
}

function feed(match: Combat) {
  for (; noted < match.moments.length; noted++) {
    const { kind, id, other, tick } = match.moments[noted]
    if (match.tick - tick > 240) continue
    const who = (i: number) => {
      const name = make('b', '', label(match.robots[i], i))
      name.style.color = seatColor(i, match.robots[i].team)
      return name
    }
    const bot = match.robots[id]
    if (id === local && kind === 'spawn') message('Back in the fight')
    if (kind === 'spawn' || kind === 'slam') continue
    const line = make('li')
    if (kind === 'ko') line.append(...(other >= 0 ? [who(other), ' knocked out ', who(id)] : [who(id), id === local ? ' are out' : ' is out']))
    else if (kind === 'leave') line.append(who(id), ' left the match')
    else {
      line.className = 'minor'
      line.append(who(id), ' · ' + bot.spec.power)
    }
    if (kind === 'ko' && other === local) message('Knocked out ' + label(bot, id))
    const list = el('feed')
    list.append(line)
    while (list.children.length > 5) list.firstChild!.remove()
    window.setTimeout(() => line.remove(), kind === 'power' ? 2600 : 5500)
  }
}

function fightHud(match: Combat, view: View) {
  const hill = match.rules.mode === 'moving' ? hillAt(match.rules.mode, match.tick) : undefined
  const angle = view.bearing(hill)
  const { rival, watching } = view
  const again = respawns(match.rules.mode)
  const bearing = el('bearing')
  bearing.hidden = angle === null
  if (angle !== null) {
    bearing.style.color = hill ? '#ffcd39' : seatColor(rival, match.robots[rival].team)
    bearing.style.left = 50 + Math.sin(angle) * 40 + '%'
    bearing.style.top = 49 - Math.cos(angle) * 22 + '%'
    bearing.querySelector('span')!.style.transform = 'rotate(' + (angle - Math.PI / 2) + 'rad)'
    write('target', hill ? 'Hill' : label(match.robots[rival], rival))
  }
  write('clock', clock(match.limit - match.tick))
  write('goal', objective(match))
  el('clock').classList.toggle('late', match.limit - match.tick < 1800)
  feed(match)
  const counters: string[] = []
  for (const [i, bot] of match.robots.entries()) {
    const row = rows[i]
    if (!row) continue
    const hp = Math.ceil(bot.hull)
    const score = isHill(match.rules.mode) ? Math.floor(bot.hill + 1e-9) + 's' : again ? bot.kos + ' KO' : hp + '%'
    const text = bot.left ? 'Left' : bot.out ? again ? 'Back in ' + Math.ceil(bot.respawn / 60) : 'Out' : score
    if (row.shown !== text + hp) {
      row.shown = text + hp
      row.value.textContent = text
      row.bar.style.width = row.health.style.width = (bot.out ? 0 : bot.hull) + '%'
      row.root.classList.toggle('out', bot.out)
    }
    row.root.classList.toggle('charged', bot.power >= 100 || bot.active > 0)
    const place = i === watching ? null : view.tag(i)
    row.tag.hidden = !place
    if (place) {
      const scale = Math.max(.72, Math.min(1.05, 9 / Math.max(place.distance, 1)))
      row.tag.style.transform = 'translate(' + place.x.toFixed(1) + 'px,' + place.y.toFixed(1) + 'px) translate(-50%,-100%) scale(' + scale.toFixed(2) + ')'
    }
    if (i !== watching && i !== rival) continue
    const id = i === watching ? 'p-' : 'b-'
    const other = innerWidth <= 670 ? (bot.cpu ? bot.model : bot.name || bot.model) : (bot.name || 'CPU') + ' · ' + bot.model
    write(id + 'label', i === local ? bot.model : other)
    el(id + 'bar').parentElement!.parentElement!.style.setProperty('--accent', seatColor(i, bot.team))
    const spin = Math.round(bot.omega * 100 / bot.spec.max) + '%'
    write(id + 'hp', hp + '%')
    el(id + 'bar').style.width = bot.hull + '%'
    const tires = bot.tires.filter(Boolean).length
    const armor = bot.armor.filter(Boolean).length
    const weapon = !bot.weapon ? 'Weapon lost' : bot.jam ? 'Weapon jammed' : 'Weapon ' + spin
    write(id + 'parts', weapon + (innerWidth < 680 ? '\n' : '  ·  ') + 'Armor ' + armor + '/2  ·  Wheels ' + tires + '/' + bot.tires.length)
    if (!bot.out && bot.immobilized >= 45) {
      const remaining = Math.ceil((match.countOut - bot.immobilized) / 60)
      const hint = i === local && bot.canRight ? compact.matches ? ' · Tap Right to flip back' : ' · Press Q to flip back' : ''
      counters.push(label(bot, i) + ' · Out in ' + remaining + hint)
    }
  }
  const me = match.robots[local]
  write('power', !me.weapon ? 'Broken' : me.jam ? 'Jammed' : me.enabled ? 'Weapon on' : 'Weapon off')
  el('weapon').classList.toggle('armed', me.enabled && !!me.weapon && !me.jam)
  el('right').hidden = me.out || !me.canRight
  el('weapon').hidden = el('charge').hidden = me.out
  const ready = me.power >= 100 && !me.active
  el('charge-bar').style.transform = 'scaleX(' + (me.active ? me.active / me.spec.ticks : me.power / 100).toFixed(3) + ')'
  el('charge').classList.toggle('ready', ready)
  el('charge').classList.toggle('active', me.active > 0)
  const charging = !ready && !me.active && me.grounded && me.position.y < .45 && ground(match.venue, me.position.x, me.position.z)?.kind === 'charge'
  write('charge-name', !match.rules.charge ? 'Power off' : charging ? '3× Charge' : me.spec.power)
  if (ready && !charged) message(me.spec.power + ' ready')
  charged = ready
  const back = me.respawn ? 'Back in ' + Math.ceil(me.respawn / 60) : ''
  write('count', me.out ? back || 'Knocked out · Watching ' + label(match.robots[watching], watching) : counters.join('  /  '))
  el('count').classList.toggle('calm', me.out)
}

export function showResult(combat: Combat, seat: number) {
  const { reason, winner, winners, scores, totals } = combat.result!
  const { mode } = combat.rules
  const { robots } = combat
  local = seat
  const won = winners.includes(seat)
  const side = mode === 'teams' && winner ? teams[winner.team].name + ' team wins' : ''
  write('outcome', !winners.length ? 'Draw' : won ? 'Victory' : side || (robots.length > 2 && winner ? (winner.name || winner.model) + ' wins' : 'Defeat'))
  write('reason', modeInfo[mode].name + '  /  ' + reason + '  /  ' + clock(combat.tick))
  const again = respawns(mode)
  const heads = ['', 'Driver', ...(isHill(mode) ? ['Hill', 'KOs', 'Damage'] : again ? ['KOs', 'Lost', 'Damage'] : ['Damage', 'Aggression', 'Control', 'KOs', 'Total'])]
  el('columns').replaceChildren(...heads.map(h => make('th', '', h)))
  const order = robots.map((_, i) => i).sort((a, b) => Number(winners.includes(b)) - Number(winners.includes(a)) || totals[b] - totals[a] || b - a)
  el('scores').replaceChildren(...order.map((i, place) => {
    const bot = robots[i], line = make('tr', i === seat ? 'mine' : '')
    line.style.setProperty('--accent', seatColor(i, bot.team))
    const name = make('td', 'who', label(bot, i))
    name.append(make('small', '', bot.model + (bot.left ? ' · left' : '')))
    const values = scores.map((row, n) => isHill(mode) && n === 0 ? row[i] + 's' : String(row[i]))
    if (!again) values.push(String(bot.kos), String(totals[i]))
    line.append(make('td', 'place', String(place + 1)), name, ...values.map(v => make('td', '', v)))
    return line
  }))
  document.querySelector<HTMLDialogElement>('#result')!.showModal()
}
