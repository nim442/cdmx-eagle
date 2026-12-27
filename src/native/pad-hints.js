// Keep the player's current control names on the timed prompts, the
// map and the pause screen. No device identifiers are stored.
import {t} from '../i18n/index.js'
const labels={E:'LT',Shift:'RT',F:'B',Space:'A',B:'Y',Q:'X',Z:'LB',J:'RB',
  C:'D ↓',X:'D ↑',R:'D ←',N:'D →',H:'View',Tab:'Menu',Esc:'Menu',
  A:'L ←',D:'L →',W:'L ↑',S:'L ↓','←':'L ←','→':'L →','↑':'L ↑','↓':'L ↓'}
const $=id=>document.getElementById(id)
export function padHints(){
  const el=document.documentElement
  const restore=[]
  function bind(q,value){
    if(!q)return
    restore.push([q,q.textContent,value])
  }
  // Do not change the labels of inactive touch or keyboard controls.
  for(const key of document.querySelectorAll('#flightHelp kbd,#glanceTip kbd,#recall kbd,#hints kbd,#again kbd,#retry kbd,#next kbd')){
    const word=key.textContent
    bind(key,({A:'L',D:'↔',S:'L',W:'↕'})[word]||labels[word])
  }
  bind(document.querySelector('#photoStart .desktop'),'· X')
  bind(document.querySelector('#fly .key'),'A')
  bind(document.querySelector('#tour .key'),'X')
  bind(document.querySelector('#replayExit kbd'),'B')
  bind(document.querySelector('#raceLine kbd'),'LB')
  const guideSpans=[...($('guideKeys')?.children||[])]
  let on=false
  function renderGuideKeys(){
    const keys=on?['LB  RB  ','D-pad  ','A  ','B  ']:['← →  ','↑ ↓  ','Enter  ','Esc  ']
    const names=[t('guide.keysLists'),t('guide.keysChoose'),t('guide.keysFly'),t('guide.keysBack')]
    for(const [i,q] of guideSpans.entries())q.textContent=keys[i]+' '+names[i]
  }
  renderGuideKeys()
  return {
    show(active){
      if(active===on)return false
      on=active
      for(const [q,old,current] of restore)q.textContent=on?current:old
      renderGuideKeys()
      el.classList.toggle('on-pad',on)
      return true
    },
    refresh:renderGuideKeys,
    get keys(){return on?labels:null},
    words(value){
      return on&&typeof value==='string'?value.replace(/\b(?:W|S|A|D|E|F|Z|J|Q|R|Shift|Space)\b|[←→]/g,key=>labels[key]):value
    }
  }
}
