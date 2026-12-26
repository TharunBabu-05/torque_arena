import { layouts, venues, type Venue } from './venue'
import { roster, specs, type Model } from './robot'
import { choices, goals, isHill, modeInfo, modes, respawns, type Rules } from './rules'

export const el = (id: string) => document.getElementById(id)!
const base = import.meta.env.BASE_URL + 'thumbs/'
export const robotImage = (model: Model) => base + model.toLowerCase() + '.jpg'
export const arenaImage = (venue: Venue) => base + layouts[venue].slug + '.jpg'

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, name = '', text = '') {
  const node = document.createElement(tag)
  if (name) node.className = name
  if (text) node.textContent = text
  return node
}

function gallery<V extends string>(id: string, items: readonly V[], card: (item: V) => HTMLElement[], tint: (item: V) => string) {
  const dialog = document.querySelector<HTMLDialogElement>('#' + id)!
  const grid = dialog.querySelector('.cards')!
  let choose: (item: V) => void = () => {}
  const buttons = items.map(item => {
    const button = make('button', 'card')
    button.dataset.value = item
    button.style.setProperty('--tint', tint(item))
    button.append(...card(item))
    button.onclick = () => { dialog.close(); choose(item) }
    grid.append(button)
    return button
  })
  dialog.querySelector<HTMLButtonElement>('.close')!.onclick = () => dialog.close()
  return (current: V, done: (item: V) => void) => {
    choose = done
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.value === current))
    dialog.showModal()
    buttons[items.indexOf(current)]?.focus({ preventScroll: true })
  }
}

function image(src: string) {
  const picture = make('img')
  picture.src = src
  picture.alt = ''
  picture.loading = 'lazy'
  picture.draggable = false
  return picture
}

export const pickArena = gallery('maps', venues, venue => [
  image(arenaImage(venue)), make('b', '', venue), make('span', '', layouts[venue].note),
], venue => layouts[venue].color)

export const pickRobot = gallery('robots', roster, model => {
  const { label, trait, power } = specs[model]
  const charge = make('span', 'power', power)
  return [image(robotImage(model)), make('b', '', model), make('small', '', label), make('span', '', trait), charge]
}, () => '#ffba0b')

const names: Record<keyof Rules, string> = {
  mode: 'Mode', minutes: 'Match length', goal: 'Score to win', damage: 'Damage', charge: 'Power charging', traps: 'Arena traps',
  tuning: 'Tuning kits', friendly: 'Friendly fire', cpus: 'Computer drivers', skill: 'Computer skill',
}
function describe(key: keyof Rules, value: unknown, rules: Rules) {
  if (key === 'mode') return modeInfo[value as Rules['mode']].name
  if (key === 'minutes') return value + (value === 1 ? ' minute' : ' minutes')
  if (key === 'goal') return isHill(rules.mode) ? goals.hill[value as number] + ' seconds' : goals.deathmatch[value as number] + ' knockouts'
  if (key === 'damage') return Number(value) * 100 + '%'
  if (key === 'charge') return ['Off', 'Slow', 'Normal', 'Double'][choices.charge.indexOf(value as 1)]
  if (key === 'skill') return ['Rookie', 'Skilled', 'Expert'][value as number]
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  return String(value)
}
export const summary = (rules: Rules) => modeInfo[rules.mode].name + '  /  ' + rules.minutes + ':00'

// The same settings form serves solo fights and the host of a room. Guests
// see it read-only.
export class RulesForm {
  private readonly fields = new Map<keyof Rules, HTMLSelectElement>()
  private readonly note = make('p', 'rule-note')
  private rules!: Rules

  constructor(root: HTMLElement, solo: boolean, change: (rules: Rules) => void) {
    for (const key of Object.keys(names) as (keyof Rules)[]) {
      const label = make('label', key === 'mode' ? 'wide' : '', names[key])
      const select = make('select')
      select.dataset.rule = key
      const values = key === 'mode' ? modes : solo && key === 'cpus' ? choices.cpus.slice(1) : choices[key]
      values.forEach((_, i) => select.add(new Option('', String(i))))
      select.onchange = () => {
        this.rules = { ...this.rules, [key]: values[Number(select.value)] }
        this.set(this.rules)
        change(this.rules)
      }
      ;(select as HTMLSelectElement & { values: readonly unknown[] }).values = values
      label.append(select)
      root.append(label)
      if (key === 'mode') root.append(this.note)
      this.fields.set(key, select)
    }
  }

  set(rules: Rules, locked = false) {
    this.rules = rules
    this.note.textContent = modeInfo[rules.mode].note
    for (const [key, select] of this.fields) {
      const { values } = select as HTMLSelectElement & { values?: readonly unknown[] }
      values!.forEach((value, i) => { select.options[i].text = describe(key, value, rules) })
      select.value = String(Math.max(0, values!.indexOf(rules[key])))
      select.disabled = locked
      select.parentElement!.hidden = (key === 'goal' && !respawns(rules.mode)) || (key === 'friendly' && rules.mode !== 'teams') ||
        (key === 'skill' && !rules.cpus)
    }
  }
}
