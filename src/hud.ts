import { HALF, TOP_SPEED, type Drive, type Simulation } from './simulation'
import type { View } from './graphics/view'
import { COUNT_OUT, ROUND, type Combat } from './combat'

const speed = document.getElementById('speed')!
const gear = document.getElementById('gear')!
const fill = document.getElementById('fill')!
const notice = document.getElementById('notice')!
const keys = document.querySelectorAll<HTMLElement>('.keys span.keyboard kbd')
const map = document.querySelector<HTMLCanvasElement>('#radar')!.getContext('2d')!
let expiry = 0

export function message(label: string) {
  notice.textContent = label
  notice.classList.add('visible')
  clearTimeout(expiry)
  expiry = window.setTimeout(() => notice.classList.remove('visible'), 1500)
}

export function telemetry(sim: Simulation, drive: Drive, view: View) {
  if (sim.combat) fightHud(sim.combat, view.rivalBearing())
  const velocity = sim.speed
  const label = String(Math.round(velocity * 3.6)).padStart(2, '0')
  const state = drive.brake ? 'B' : drive.throttle > 0 ? 'D' : drive.throttle < 0 ? 'R' : 'N'
  if (speed.textContent !== label) speed.textContent = label
  if (gear.textContent !== state) gear.textContent = state
  fill.style.width = Math.min(100, (1 + Math.round(19 * velocity / TOP_SPEED)) * 5) + '%'
  const active = [drive.throttle > 0, drive.turn < 0, drive.throttle < 0, drive.turn > 0, drive.brake]
  keys.forEach((key, i) => key.classList.toggle('active', active[i]))

  map.clearRect(0, 0, 300, 300)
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
    map.save()
    map.translate(150 + node.position.x * 137 / HALF, 150 + node.position.z * 137 / HALF)
    map.rotate(-heading)
    if (i === 0 || sim.combat) {
      map.fillStyle = i === 0 ? '#ffbd0a' : '#ff4055'
      map.shadowBlur = 16
      map.shadowColor = map.fillStyle
      map.fill(new Path2D('M0 -19 13 13 0 7 -13 13Z'))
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

function fightHud(match: Combat, angle: number | null) {
  const bearing = el('bearing')
  bearing.hidden = angle === null
  if (angle !== null) {
    bearing.style.left = 50 + Math.sin(angle) * 40 + '%'
    bearing.style.top = 49 - Math.cos(angle) * 22 + '%'
    bearing.querySelector('span')!.style.transform = 'rotate(' + (angle - Math.PI / 2) + 'rad)'
  }
  write('clock', clock(ROUND - match.tick))
  const counters: string[] = []
  for (const [i, bot] of match.robots.entries()) {
    const id = i ? 'b-' : 'p-'
    const spin = Math.round(bot.omega * 100 / bot.spec.max) + '%'
    write(id + 'hp', Math.ceil(bot.hull) + '%')
    el(id + 'bar').style.width = bot.hull + '%'
    const tires = bot.tires.filter(Boolean).length
    const armor = bot.armor.filter(Boolean).length
    const weapon = bot.weapon ? 'Spin ' + spin : 'Weapon lost'
    const parts = 'Armor ' + armor + '/2  ·  Wheels ' + tires + '/' + bot.tires.length
    write(id + 'parts', weapon + (innerWidth < 680 ? '\n' : '  ·  ') + parts)
    if (bot.immobilized >= 45) {
      const remaining = Math.ceil((COUNT_OUT - bot.immobilized) / 60)
      counters.push((i ? 'CPU' : 'You') + ' · KO in ' + remaining)
    }
    if (i === 0) {
      write('power', !bot.weapon ? 'Broken' : bot.enabled ? 'Spin ' + spin : 'Spin off')
      el('weapon').classList.toggle('armed', bot.enabled && !!bot.weapon)
      el('right').hidden = !bot.canRight
    }
  }
  write('count', counters.join('  /  '))
}

export function showResult(combat: Combat) {
  const { reason, winner, scores } = combat.result!
  write('outcome', winner ? winner === combat.robots[0] ? 'Victory' : 'Defeat' : 'Draw')
  write('reason', reason + '  /  ' + clock(combat.tick) + ' elapsed')
  const totals = [0, 1].map(i => scores.reduce((sum, pair) => sum + pair[i], 0))
  const table = el('scores')
  table.replaceChildren()
  const labels = ['Damage', 'Aggression', 'Control', 'Total', 'Weapon hits']
  const rows = [...scores, totals, combat.robots.map(bot => bot.hits)]
  rows.forEach(([left, right], i) => {
    const row = document.createElement('tr')
    for (const value of [left, labels[i], right]) {
      const cell = document.createElement('td')
      cell.textContent = String(value)
      row.append(cell)
    }
    table.append(row)
  })
  const dialog = document.querySelector<HTMLDialogElement>('#result')!
  dialog.showModal()
}
