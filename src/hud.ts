import { pools } from './venue'
import { HALF, TOP_SPEED, type Drive, type Simulation } from './simulation'
import type { View } from './graphics/view'
import { colors } from './graphics/rig'
import { COUNT_OUT, ROUND, type Combat } from './combat'

const speed = document.getElementById('speed')!
const gear = document.getElementById('gear')!
const fill = document.getElementById('fill')!
const notice = document.getElementById('notice')!
const keys = document.querySelectorAll<HTMLElement>('.keys span.keyboard kbd')
const map = document.querySelector<HTMLCanvasElement>('#radar')!.getContext('2d')!
const compact = matchMedia('(pointer: coarse), (max-width: 820px)')
const marker = new Path2D('M0 -19 13 13 0 7 -13 13Z')
let expiry = 0

export function message(label: string) {
  notice.textContent = label
  notice.classList.add('visible')
  clearTimeout(expiry)
  expiry = window.setTimeout(() => notice.classList.remove('visible'), 1500)
}

export function telemetry(sim: Simulation, drive: Drive, view: View, online = false) {
  if (sim.combat) fightHud(sim.combat, view, sim.localIndex, online)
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
  if (sim.venue === 'Garden Yard') {
    const k = 137/HALF
    map.fillStyle = '#5ecce552'
    for (const [x,z,rx,rz] of pools) {
      map.beginPath()
      map.ellipse(150+x*k,150+z*k,rx*k,rz*k,0,0,Math.PI*2)
      map.fill()
    }
  }
  map.lineWidth = 2
  map.strokeStyle = '#d6eaff25'
  map.beginPath()
  for (let i = 1; i < 6; i++) {
    map.moveTo(50 * i, 0)
    map.lineTo(50 * i, 300)
    map.moveTo(0, 50 * i)
    map.lineTo(300, 50 * i)
  }
  map.stroke()
  map.strokeStyle = '#d6eaff74'
  map.strokeRect(13, 13, 274, 274)
  map.beginPath()
  map.arc(150, 150, 44, 0, Math.PI * 2)
  map.stroke()
  view.actors.forEach(({ node, heading }, i) => {
    if (!node.visible) return
    map.save()
    map.translate(150 + node.position.x * 137 / HALF, 150 + node.position.z * 137 / HALF)
    map.rotate(-heading)
    if (i === 0 || sim.combat) {
      map.fillStyle = colors[i]
      map.shadowBlur = 16
      map.shadowColor = map.fillStyle
      map.fill(marker)
    } else {
      map.fillStyle = '#d8e3eb'
      map.fillRect(-6, -6, 12, 12)
    }
    map.restore()
  })
}

const el = (id: string) => document.getElementById(id)!
function write(id: string, value: string) {
  const item = el(id)
  if (item.textContent !== value) item.textContent = value
}

function clock(ticks: number) {
  const seconds = Math.ceil(ticks / 60)
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
}

function fightHud(match: Combat, view: View, local: number, online: boolean) {
  const angle = view.rivalBearing()
  const rival = view.rival
  const bearing = el('bearing')
  bearing.style.color = colors[rival]
  bearing.hidden = angle === null
  if (angle !== null) {
    bearing.style.left = 50 + Math.sin(angle) * 40 + '%'
    bearing.style.top = 49 - Math.cos(angle) * 22 + '%'
    bearing.querySelector('span')!.style.transform = 'rotate(' + (angle - Math.PI / 2) + 'rad)'
  }
  write('target', online ? 'P' + (rival + 1) : 'CPU')
  write('clock', clock(ROUND - match.tick))
  const counters: string[] = []
  for (const [i, bot] of match.robots.entries()) {
    if (i !== local && i !== rival) continue
    const id = i === local ? 'p-' : 'b-'
    write(id + 'label', (online ? 'P' + (i + 1) + ' ' : '') + bot.model)
    el(id + 'bar').parentElement!.parentElement!.style.setProperty('--accent', colors[i])
    const spin = Math.round(bot.omega * 100 / bot.spec.max) + '%'
    write(id + 'hp', Math.ceil(bot.hull) + '%')
    el(id + 'bar').style.width = bot.hull + '%'
    const tires = bot.tires.filter(Boolean).length
    const armor = bot.armor.filter(Boolean).length
    const weapon = bot.weapon ? 'Spin ' + spin : 'Weapon lost'
    const parts = 'Armor ' + armor + '/2  ·  Wheels ' + tires + '/' + bot.tires.length
    write(id + 'parts', weapon + (innerWidth < 680 ? '\n' : '  ·  ') + parts)
    if (!bot.out && bot.immobilized >= 45) {
      const remaining = Math.ceil((COUNT_OUT - bot.immobilized) / 60)
      counters.push((i === local ? 'You' : online ? 'P' + (i + 1) : 'CPU') + ' · KO in ' + remaining)
    }
    if (i === local) {
      write('power', !bot.weapon ? 'Broken' : bot.enabled ? 'Spin ' + spin : 'Spin off')
      el('weapon').classList.toggle('armed', bot.enabled && !!bot.weapon)
      el('right').hidden = bot.out || !bot.canRight
      el('weapon').hidden = bot.out
    }
  }
  write('count', match.robots[local].out ? 'Knocked out · Spectating' : counters.join('  /  '))
  write('others', online && match.robots.length > 2 ? match.robots.map((r, i) =>
    'P' + (i + 1) + (r.out ? ' OUT' : ' ' + Math.ceil(r.hull) + '%')).join('   ·   ') : '')
}

export function showResult(combat: Combat, local: number, online: boolean) {
  const { reason, winner, scores } = combat.result!
  const won = winner === combat.robots[local]
  const leader = winner && online && !won ? 'P' + (combat.robots.indexOf(winner) + 1) + ' wins' : 'Defeat'
  write('outcome', winner ? won ? 'Victory' : leader : 'Draw')
  write('reason', reason + '  /  ' + clock(combat.tick) + ' elapsed')
  const totals = combat.robots.map((_, i) => Math.round(100 * scores.reduce((sum, row) => sum + row[i], 0)) / 100)
  const table = el('scores')
  const head = el('columns')
  table.replaceChildren()
  head.replaceChildren()
  const add = (line: HTMLElement, label: string, values: (string | number)[]) => {
    for (const [i, value] of [label, ...values].entries()) {
      const cell = document.createElement(line === head ? 'th' : 'td')
      cell.textContent = String(value)
      cell.style.color = i ? colors[i - 1] : '#eef3fc'
      line.append(cell)
    }
  }
  add(head, 'Scorecard', combat.robots.map((_, i) => i === local ? 'You' : online ? 'P' + (i + 1) : 'CPU'))
  const labels = ['Damage', 'Aggression', 'Control', 'Total', 'Weapon hits']
  const rows = [...scores, totals, combat.robots.map(bot => bot.hits)]
  rows.forEach((values, i) => {
    const row = document.createElement('tr')
    add(row, labels[i], values)
    table.append(row)
  })
  document.querySelector<HTMLDialogElement>('#result')!.showModal()
}
