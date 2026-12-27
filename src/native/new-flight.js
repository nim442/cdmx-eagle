// A change of solar elevation loads a different solution for light
// transport in the streets. Preserve this paused flight in its own tab.
import {sunlight} from './surface-light.js'
import {onLangChange,t} from '../i18n/index.js'
export function lightChoices(){
const high=sunlight(location.search)[1]>.6
const button=document.getElementById('sunlightShift')
const choice=new URLSearchParams(location.search).get('sun')??(high?'high':'low')
const bar=document.createElement('div')
bar.id='sunStations'
bar.setAttribute('role','group')
const note=document.createElement('span')
bar.append(note)
const items=[]
for(const key of ['low','high','court','copal','comal','lake','bridge']){
  const target=new URL(location.href)
  target.search=''
  target.hash=''
  target.searchParams.set('sun',key)
  target.searchParams.set('city','cdmx')
  const b=key===(high?'low':'high')?button:document.createElement('button')
  b.type='button'
  b.setAttribute('aria-pressed',String(choice===key))
  b.onclick=()=>window.open(target.href,'_blank','noopener')
  bar.append(b)
  items.push([key,b])
}
function render(){
  bar.setAttribute('aria-label',t('guide.sunGroupLabel'))
  note.textContent=t('guide.sunNote')
  for(const [key,b] of items){
    const label=t('guide.sun.'+key)
    b.textContent=label
    b.title=t('guide.sunOptionTitle',{name:label.toLowerCase()})
    b.setAttribute('aria-label',b.title)
  }
}
render()
const unsub=onLangChange(render)
document.getElementById('resumeBar').before(bar)
return unsub
}
