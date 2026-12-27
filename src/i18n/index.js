import en from './en.json' with { type: 'json' }
import es from './es.json' with { type: 'json' }
import nhe from './nhe.json' with { type: 'json' }
import pt from './pt.json' with { type: 'json' }

export const LANGS = ['en', 'es', 'nhe', 'pt']
export const STORAGE_KEY = 'cdmx-eagle-lang'
export const LANG_META = {
  en: { short: 'EN', label: 'English' },
  es: { short: 'ES', label: 'Español' },
  nhe: { short: 'NAH', label: 'Nahuatl (Huasteca)' },
  pt: { short: 'PT', label: 'Português' }
}

const DICTS = { en, es, nhe, pt }

// Build reverse lookup from exact English strings in en.json -> key
const EN_TO_KEY = new Map()
for (const [key, value] of Object.entries(en)) {
  if (!EN_TO_KEY.has(value)) EN_TO_KEY.set(value, key)
}

function normalizeLang(code) {
  if (!code || typeof code !== 'string') return null
  const lower = code.trim().toLowerCase()
  if (LANGS.includes(lower)) return lower
  if (lower === 'nah') return 'nhe'
  const base = lower.split(/[-_]/)[0]
  if (LANGS.includes(base)) return base
  return null
}

function detectInitialLang() {
  if (typeof location !== 'undefined') {
    try {
      const fromUrl = normalizeLang(new URLSearchParams(location.search).get('lang'))
      if (fromUrl) return fromUrl
    } catch {}
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = normalizeLang(localStorage.getItem(STORAGE_KEY))
      if (saved) return saved
    } catch {}
  }
  return 'en'
}

let currentLang = detectInitialLang()
const listeners = new Set()

export function getLang() {
  return currentLang
}

export function t(key, vars) {
  const dict = DICTS[currentLang] || en
  let value = Object.hasOwn(dict, key) ? dict[key] : (Object.hasOwn(en, key) ? en[key] : key)
  if (vars) {
    value = value.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) =>
      Object.hasOwn(vars, name) ? String(vars[name]) : match
    )
  }
  return value
}

const DYNAMIC_RULES = [
  [/^Talon chain ×(\d+)$/, m => t('award.talonChain', { n: m[1] })],
  [/^Rebound ×(\d+)$/, m => t('award.reboundChain', { n: m[1] })],
  [/^(\d+) keels · perfect$/, m => t('award.keelsPerfect', { n: m[1] })],
  [/^(\d+) keels · breach$/, m => t('award.keelsBreach', { n: m[1] })],
  [/^(\d+) keels$/, m => t('award.keels', { n: m[1] })],
  [/^(\d+) houses cleared$/, m => t('lesson.housesCleared', { n: m[1] })],
  [/^(\d+) houses$/, m => t('move.action.housesCount', { n: m[1] })],
  [/^Hold to 82°\s+·\s+(\d+)°$/, m => t('lesson.hold82', { angle: m[1] })],
  [/^Hold to 170°\s+·\s+(\d+)°$/, m => t('lesson.hold170', { angle: m[1] })],
  [/^Turn left\s+·\s+(\d+)°$/, m => t('lesson.turnLeftAngle', { angle: m[1] })],
  [/^Turn right\s+·\s+(\d+)°$/, m => t('lesson.turnRightAngle', { angle: m[1] })],
  [/^Glide\s+·\s+(.+)$/, m => t('route.glideDist', { where: m[1] })],
  [/^Beat (\d+(?:\.\d+)? s)$/, m => t('finish.beatPar', { time: m[1] })],
  [/^Hold Skim · (\d+) perfect$/, m => t('route.holdSkimPerfect', { n: m[1] })],
  [/^Hold Shift · (\d+) perfect$/, m => t('route.holdShiftPerfect', { n: m[1] })],
  [/^Hold right\s+·\s+(.+)$/, m => t('route.holdRightDist', { where: m[1] })],
  [/^Hold left\s+·\s+(.+)$/, m => t('route.holdLeftDist', { where: m[1] })],
  [/^Hold D\s+·\s+(.+)$/, m => t('route.holdDDist', { where: m[1] })],
  [/^Hold A\s+·\s+(.+)$/, m => t('route.holdADist', { where: m[1] })],
  [/^Right in (\d+) m$/, m => t('route.rightIn', { n: m[1] })],
  [/^Climb in (.+)$/, m => t('route.climbIn', { where: m[1] })],
  [/^Dive in (.+)$/, m => t('route.diveIn', { where: m[1] })],
  [/^(.+?)\s+·\s+(\d+) centres$/, m => t('route.centres', { where: m[1], n: m[2] })],
  [/^(\d+) graphics passes ready$/, m => t('loading.passesReady', { n: m[1] })]
]

export function tx(englishText) {
  if (currentLang === 'en' || typeof englishText !== 'string' || !englishText) return englishText
  const exactKey = EN_TO_KEY.get(englishText)
  if (exactKey) return t(exactKey)
  for (const [pattern, render] of DYNAMIC_RULES) {
    const match = englishText.match(pattern)
    if (match) return render(match)
  }
  return englishText
}

export function applyStaticI18n(root = typeof document !== 'undefined' ? document : null) {
  if (!root) return
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = currentLang
  }
  for (const el of root.querySelectorAll('[data-i18n]')) {
    const value = t(el.dataset.i18n)
    if (el.textContent !== value) el.textContent = value
  }
  for (const el of root.querySelectorAll('[data-i18n-kbd]')) {
    if (!el._i18nKbds) el._i18nKbds = [...el.querySelectorAll('kbd')]
    const kbds = el._i18nKbds
    const parts = t(el.dataset.i18nKbd).split(/(\{k\d+\})/g)
    const nodes = []
    for (const part of parts) {
      if (!part) continue
      const match = part.match(/^\{k(\d+)\}$/)
      if (match && kbds[Number(match[1])]) nodes.push(kbds[Number(match[1])])
      else nodes.push(document.createTextNode(part))
    }
    el.replaceChildren(...nodes)
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    el.title = t(el.dataset.i18nTitle)
  }
  for (const el of root.querySelectorAll('[data-i18n-aria-label]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel))
  }
  for (const group of root.querySelectorAll('[data-lang-switch]')) {
    group.setAttribute('aria-label', t('lang.groupLabel'))
    for (const btn of group.querySelectorAll('button[data-lang]')) {
      const code = btn.dataset.lang
      const meta = LANG_META[code]
      if (meta) {
        btn.title = meta.label
        btn.setAttribute('aria-label', meta.label)
      }
      btn.setAttribute('aria-pressed', String(code === currentLang))
      if (!btn._i18nBound) {
        btn._i18nBound = true
        btn.addEventListener('pointerdown', e => e.stopPropagation())
        btn.addEventListener('click', e => {
          e.stopPropagation()
          setLang(code, { syncUrl: true })
          btn.blur()
        })
      }
    }
  }
}

export function setLang(code, { syncUrl = true } = {}) {
  const next = normalizeLang(code) || 'en'
  const changed = next !== currentLang
  currentLang = next
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem(STORAGE_KEY, currentLang) } catch {}
  }
  if (syncUrl && typeof location !== 'undefined' && typeof history !== 'undefined') {
    try {
      const url = new URL(location.href)
      url.searchParams.set('lang', currentLang)
      history.replaceState(history.state, '', url)
    } catch {}
  }
  if (typeof document !== 'undefined') {
    applyStaticI18n(document)
  }
  if (changed) {
    for (const fn of [...listeners]) {
      try { fn(currentLang) } catch {}
    }
  }
  return currentLang
}

export function onLangChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function initI18n(root = typeof document !== 'undefined' ? document : null) {
  currentLang = detectInitialLang()
  if (root) applyStaticI18n(root)
  return currentLang
}
