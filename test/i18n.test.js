import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { courses } from '../src/native/courses.js'
import { moves, places } from '../src/native/flight-lessons.js'
import en from '../src/i18n/en.json' with { type: 'json' }
import es from '../src/i18n/es.json' with { type: 'json' }
import nhe from '../src/i18n/nhe.json' with { type: 'json' }
import pt from '../src/i18n/pt.json' with { type: 'json' }
import {
  LANGS,
  LANG_META,
  STORAGE_KEY,
  getLang,
  setLang,
  onLangChange,
  t,
  tx,
  applyStaticI18n
} from '../src/i18n/index.js'

const dicts = { en, es, nhe, pt }

test('locale metadata and default language contract', () => {
  assert.deepEqual(LANGS, ['en', 'es', 'nhe', 'pt'])
  assert.equal(STORAGE_KEY, 'cdmx-eagle-lang')
  assert.equal(getLang(), 'en')
  assert.deepEqual(LANG_META.nhe, { short: 'NAH', label: 'Nahuatl (Huasteca)' })
  assert.deepEqual(LANG_META.es, { short: 'ES', label: 'Español' })
  assert.deepEqual(LANG_META.pt, { short: 'PT', label: 'Português' })
})

test('all four locale files have complete key parity and preserved placeholders', () => {
  const enKeys = Object.keys(en)
  assert.ok(enKeys.length > 700)
  for (const code of LANGS) {
    const dict = dicts[code]
    assert.deepEqual(Object.keys(dict), enKeys, `key mismatch in ${code}.json`)
    for (const key of enKeys) {
      assert.equal(typeof dict[key], 'string', `${code}:${key} must be a string`)
      assert.ok(dict[key].trim().length > 0, `${code}:${key} must be non-empty`)
      const enPh = [...en[key].matchAll(/\{[a-zA-Z0-9_]+\}/g)].map(m => m[0]).sort()
      const locPh = [...dict[key].matchAll(/\{[a-zA-Z0-9_]+\}/g)].map(m => m[0]).sort()
      assert.deepEqual(locPh, enPh, `placeholder mismatch in ${code}:${key}`)
    }
  }
})

test('every data-i18n attribute in index.html maps to an existing en.json key', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const attrRe = /data-i18n(?:-(?:kbd|title|aria-label))?="([^"]+)"/g
  let count = 0
  for (const match of html.matchAll(attrRe)) {
    const key = match[1]
    assert.ok(Object.hasOwn(en, key), `Missing i18n key referenced in index.html: ${key}`)
    count++
  }
  assert.ok(count > 100, `Expected >100 data-i18n attributes in index.html, got ${count}`)
})

test('all courses, moves, places and dynamic patterns translate cleanly via tx()', () => {
  try {
    for (const code of ['es', 'nhe', 'pt']) {
      setLang(code, { syncUrl: false })
      for (const c of courses) {
        assert.notEqual(tx(c.title), c.title, `Course title not translated in ${code}: ${c.title}`)
        assert.notEqual(tx(c.skill), c.skill, `Course skill not translated in ${code}: ${c.skill}`)
        assert.notEqual(tx(c.help), c.help, `Course help not translated in ${code}: ${c.help}`)
        if (c.touch) assert.notEqual(tx(c.touch), c.touch, `Course touch not translated in ${code}: ${c.touch}`)
      }
      for (const item of [...moves, ...places]) {
        assert.notEqual(tx(item.tip), item.tip, `Tip not translated in ${code}: ${item.name}`)
      }
      // Dynamic templates
      const samples = [
        'Talon chain ×3',
        'Rebound ×4',
        '2 keels · perfect',
        'Hold to 82°   ·   45°',
        'Turn left   ·   60°',
        'Right in 12 m',
        'Glide  ·  15 m',
        'Hold Shift · 2 perfect',
        '14 m  ·  3 centres',
        '25 graphics passes ready'
      ]
      for (const sample of samples) {
        assert.notEqual(tx(sample), sample, `Dynamic pattern not translated in ${code}: ${sample}`)
      }
    }
  } finally {
    setLang('en', { syncUrl: false })
  }
})

test('setLang syncs localStorage, URL, subscribers and preserves <kbd> nodes in DOM', () => {
  const store = new Map()
  const prevStorage = globalThis.localStorage
  const prevDoc = globalThis.document
  const prevLoc = globalThis.location
  const prevHist = globalThis.history
  let replacedUrl = null

  // Minimal DOM stub for applyStaticI18n
  function makeEl(tag, attrs = {}, text = '', children = []) {
    const el = {
      tagName: tag.toUpperCase(),
      dataset: { ...attrs },
      attributes: {},
      textContent: text,
      title: '',
      children: [...children],
      setAttribute(k, v) { this.attributes[k] = String(v) },
      querySelectorAll(sel) {
        if (sel === 'kbd') return this.children.filter(c => c.tagName === 'KBD')
        if (sel === 'button[data-lang]') return this.children.filter(c => c.tagName === 'BUTTON')
        return []
      },
      replaceChildren(...nodes) { this.children = nodes },
      addEventListener() {}
    }
    return el
  }

  const kbdA = makeEl('kbd', {}, 'A')
  const kbdD = makeEl('kbd', {}, 'D')
  const hintEl = makeEl('div', { i18nKbd: 'launch.hintSteer' }, '', [kbdA, kbdD])
  const titleEl = makeEl('h2', { i18n: 'guide.title' }, 'Flight guide')
  const btnEn = makeEl('button', { lang: 'en' }, 'EN')
  const btnNhe = makeEl('button', { lang: 'nhe' }, 'NAH')
  const group = makeEl('div', { langSwitch: '' }, '', [btnEn, btnNhe])

  const docStub = {
    documentElement: { lang: 'en' },
    createTextNode: s => ({ nodeType: 3, textContent: s }),
    querySelectorAll(sel) {
      if (sel === '[data-i18n]') return [titleEl]
      if (sel === '[data-i18n-kbd]') return [hintEl]
      if (sel === '[data-lang-switch]') return [group]
      return []
    }
  }

  const seen = []
  const unsub = onLangChange(code => seen.push(code))

  try {
    globalThis.localStorage = {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v))
    }
    globalThis.document = docStub
    globalThis.location = { href: 'https://example.test/index.html', search: '' }
    globalThis.history = { state: null, replaceState: (_s, _t, u) => { replacedUrl = String(u) } }

    applyStaticI18n(docStub)
    setLang('nhe', { syncUrl: true })

    assert.equal(getLang(), 'nhe')
    assert.equal(store.get(STORAGE_KEY), 'nhe')
    assert.equal(docStub.documentElement.lang, 'nhe')
    assert.equal(replacedUrl, 'https://example.test/index.html?lang=nhe')
    assert.equal(titleEl.textContent, nhe['guide.title'])
    assert.equal(btnNhe.attributes['aria-pressed'], 'true')
    assert.equal(btnEn.attributes['aria-pressed'], 'false')
    // Verify exact <kbd> node identity and verbatim text are preserved!
    assert.ok(hintEl.children.includes(kbdA))
    assert.ok(hintEl.children.includes(kbdD))
    assert.equal(kbdA.textContent, 'A')
    assert.equal(kbdD.textContent, 'D')

    setLang('es', { syncUrl: true })
    assert.equal(titleEl.textContent, es['guide.title'])
    assert.ok(hintEl.children.includes(kbdA))
    assert.ok(hintEl.children.includes(kbdD))
    assert.equal(kbdA.textContent, 'A')
    assert.equal(kbdD.textContent, 'D')

    setLang('pt', { syncUrl: true })
    assert.equal(titleEl.textContent, pt['guide.title'])
    assert.deepEqual(seen, ['nhe', 'es', 'pt'])
  } finally {
    unsub()
    setLang('en', { syncUrl: false })
    globalThis.localStorage = prevStorage
    globalThis.document = prevDoc
    globalThis.location = prevLoc
    globalThis.history = prevHist
  }
})
