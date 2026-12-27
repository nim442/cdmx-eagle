import {graphics} from './device.js'
import {flightSession} from './residency.js'
import {flightKeys} from './flight-keys.js'
import {raptor} from './raptor.js'
import {Camera} from './math.js'
import {initI18n,applyStaticI18n,onLangChange,t,tx} from '../i18n/index.js'
import './flight-deck.css'

const atlas = {
  cdmx: () => [t('app.brand'), '1519', t('app.era'), t('cities.cdmx.desc')],
  rome: () => [t('cities.rome.name'), t('cities.rome.date'), 'Via Sacra', t('cities.rome.desc')],
  venice: () => [t('cities.venice.name'), '1600', 'Canal Grande', t('cities.venice.desc')],
  london: () => [t('cities.london.name'), '1895', 'Cannon Street', t('cities.london.desc')]
}
const $ = id => document.getElementById(id)

export async function startGame(levels) {
  initI18n(document)
  if (window.eagleLibrary) {
    const {content} = await import('./city-library.js')
    window.eagleContent = content
  }
  const canvas = $('world'), menu = $('departures'), ui = $('islandUI')
  const packs = window.eagleContent
  const query = new URLSearchParams(location.search)
  const installed = Object.keys(levels).filter(k => k === 'cdmx' || packs?.cities?.includes(k))
  const choice = query.get('city')
  if (choice in levels && !installed.includes(choice) && Object.hasOwn(levels,choice)) installed.push(choice)
  const multi = installed.length > 1
  const initial = multi ? ui.cloneNode(true) : null
  const splash = multi ? $('loading').cloneNode(true) : null
  const game = flightSession({load,close,failure})
  let hardware, currentUI = ui
  const title = id => {
    const [name, date] = atlas[id]()
    return t('app.titleCity', { city: name, date })
  }
  function preview(id) {
    menu.dataset.city = id
    $('setting').style.backgroundImage = packs?.photos?.[id] ? 'url("' + packs.photos[id] + '")' : ''
    $('arrival').textContent = atlas[id]()[3]
  }
  function show() {
    if (!multi) return
    game.current?.result?.pause?.()
    const id = game.current?.id ?? installed[0]
    $('regions').hidden = true
    $('returnFlight').hidden = !game.current?.result || !!game.current.errors?.length
    menu.hidden = false
    document.body.style.cursor = ''
    preview(id)
    menu.querySelector('[data-pick="'+id+'"]')?.focus({preventScroll:true})
    document.title = t('app.titleChooseCity')
  }
  function back() {
    if ($('returnFlight').hidden) return
    menu.hidden = true
    $('regions').hidden = !multi
    document.title = title(game.current.id)
  }
  async function choose(id) {
    if (!installed.includes(id)) throw Error(t('cities.unavailable'))
    if (!menu.hidden && game.current?.id === id && !game.current.signal.aborted && game.current.result && !game.current.errors.length) {
      back()
      return game.current.result
    }
    menu.hidden = true
    $('regions').hidden = !multi
    if (multi) {
      const url = new URL(location.href)
      url.searchParams.set('city',id)
      try { history.replaceState(history.state,'',url) } catch {}
    }
    return game.select(id)
  }
  async function close(state) {
    state.result?.close?.()
    for (const key of ['oncontextmenu','onpointerdown','onpointermove','onpointerup','onpointercancel','onlostpointercapture']) canvas[key] = null
    if (state.gpu) {
      await state.gpu.device.queue.onSubmittedWorkDone().catch(()=>{})
      state.gpu.pool.release()
    }
    delete window.game
    delete window.Eagle
    delete window.test
    $('itinerary').hidden = true
    $('chapter').replaceChildren()
    $('loading')?.remove()
    currentUI.replaceWith(currentUI = initial.cloneNode(true))
    currentUI.after(splash.cloneNode(true))
    applyStaticI18n(document)
    document.documentElement.classList.remove('realistic')
    document.body.className = 'ready'
    document.body.style.cursor = ''
  }
  function failure(error,state) {
    if (state?.signal.aborted) return
    if (state?.fail) { state.fail(error); return }
    const message = error?.message || String(error)
    window.flightErrors?.push(message)
    console.error(error)
    if (query.has('probe') && error?.stack) window.flightDiagnostic=error.stack.slice(0,800)
    const panel = $('loading')
    if (!panel) return
    panel.hidden = false
    panel.classList.add('failed')
    panel.querySelector('small').textContent = message.split('\n')[0].slice(0,200)
    $('loadError').textContent = message
    $('loadRetry').hidden = false
    $('loadRetry').textContent = multi ? t('cities.choose') : t('loading.retry')
    $('loadRetry').onclick = multi ? show : () => location.reload()
  }
  async function load(state) {
    const {id,signal} = state
    const [name,date,place] = atlas[id]()
    state.errors = window.flightErrors = []
    if(query.has('probe'))window.flightDiagnostic=''
    const panel = $('loading')
    panel.hidden = false
    document.title = title(id)
    canvas.setAttribute('aria-label',t('app.canvasLabel',{city:name}))
    currentUI.hidden = id !== 'cdmx'
    if (id !== 'cdmx') {
      panel.querySelector('h2').textContent = name
      panel.querySelector('small').textContent = place + ' · ' + date
      $('loadBytes').textContent = ''
      if ($('loadScene')) {
        if (packs?.photos?.[id]) $('loadScene').src = packs.photos[id]
        else $('loadScene').remove()
      }
    }
    const progress = (n,label) => {
      if (signal.aborted) return
      const fraction = Math.max(0,Math.min(1,n))
      panel.style.setProperty('--completion',fraction)
      if (label) $('loadStep').textContent = tx(label)
      $('loadPercent').textContent = Math.round(fraction*100)+'%'
      $('loadBar').setAttribute('aria-valuenow',Math.round(fraction*100))
    }
    progress(0,'Preparing flight')
    hardware ??= await graphics(canvas,e => failure(e,game.current))
    signal.throwIfAborted()
    const gpu = state.gpu = hardware.visit(signal)
    const listen = (target,type,listener,capture=false) => target.addEventListener(type,listener,{signal,capture})
    const read = async path => {
      signal.throwIfAborted()
      if (packs?.read) return packs.read(id,path,signal)
      const response = await fetch(import.meta.env.BASE_URL + path,{signal})
      if (!response.ok) throw Error('Could not load '+path+' ('+response.status+')')
      return new Uint8Array(await response.arrayBuffer())
    }
    const keys = flightKeys()
    const player = wings => ({camera:new Camera(),eagle:raptor(wings)})
    Object.assign(state,{name,date,place,query,panel,canvas,keys,player,progress,listen,read,show,multi,
      contentReader:packs?.read ? read : null})
    gpu.device.pushErrorScope('validation')
    let result
    try { result = await levels[id](state) }
    finally {
      const issue = await gpu.device.popErrorScope()
      if (issue) throw Error(issue.message)
    }
    signal.throwIfAborted()
    return result
  }
  if (multi) {
    $('regions').onclick = $('changeCity').onclick = show
    $('returnFlight').onclick = back
    for (const id of installed) {
      const b = document.createElement('button')
      b.dataset.pick = id
      for (const label of atlas[id]().slice(0,2)) {
        const s = document.createElement('span')
        s.textContent = label
        b.append(s)
      }
      b.onpointerenter = b.onfocus = () => preview(id)
      b.onclick = () => choose(id)
      $('cities').append(b)
    }
    onLangChange(() => {
      for (const id of installed) {
        const btn = $('cities').querySelector('[data-pick="'+id+'"]')
        if (!btn) continue
        const [name, date] = atlas[id]()
        btn.children[0].textContent = name
        btn.children[1].textContent = date
      }
      if (!menu.hidden && menu.dataset.city) {
        preview(menu.dataset.city)
        document.title = t('app.titleChooseCity')
      } else if (game.current?.id) {
        document.title = title(game.current.id)
        canvas.setAttribute('aria-label',t('app.canvasLabel',{city:atlas[game.current.id]()[0]}))
      }
    })
    window.addEventListener('keydown',e=>{
      if (e.metaKey || e.altKey || e.ctrlKey) return
      if (e.code === 'KeyO') {
        e.preventDefault()
        if (!e.repeat) menu.hidden ? show() : back()
      } else if (menu.hidden) return
      else if (e.code === 'Escape') back()
      else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
        e.preventDefault()
        const index = installed.indexOf(menu.dataset.city)
        const next = (index + installed.length + (e.code==='ArrowDown'?1:-1)) % installed.length
        menu.querySelector('[data-pick="'+installed[next]+'"]').focus()
      }
      e.stopImmediatePropagation()
    },true)
  }
  if (!multi) {
    onLangChange(() => {
      const id = game.current?.id || 'cdmx'
      document.title = title(id)
      canvas.setAttribute('aria-label',t('app.canvasLabel',{city:atlas[id]()[0]}))
    })
  }
  if (query.has('probe') || query.has('record') || query.has('review')) {
    window.flightDeck = {choose,show,installed,get city(){return game.current?.id},get hardware(){return hardware}}
  }
  if (multi && !installed.includes(choice)) {
    $('loading').hidden = currentUI.hidden = true
    show()
  } else choose(installed.includes(choice)?choice:'cdmx')
}
