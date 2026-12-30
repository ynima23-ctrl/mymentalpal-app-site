(() => {
  "use strict";
  if (self !== top) return;
  const $ = id => document.getElementById(id);
  const origin = 'https://github.com/ynima23-ctrl/mymentalpal-app-site';
  const repo = 'https://api.github.com/repos/ynima23-ctrl/mymentalpal-app-site/contents/fluid-arcade/controls/';
  const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  if (location.origin !== 'https://mymentalpal.app' && !isLocal) {
    $('connection').textContent = 'Open on mymentalpal.app';
    return;
  }
  const labels = {
    adsEnabled:'Allow ads', refillAds:'Play refills', reviveAds:'Revive ads', pauseBanners:'Pause banners',
    videosPerRefill:'Videos per refill', playsPerRefill:'Plays earned', enabled:'Stage update',
    minimumVersion:'Minimum version', issuedAt:'Prepared', expiresAt:'Expires'
  };
  const flags = ['adsEnabled','refillAds','reviveAds','pauseBanners'];
  const counts = ['videosPerRefill','playsPerRefill'];
  const fields = {ads:[...flags,...counts],update:['enabled','minimumVersion','issuedAt','expiresAt']};
  const validInt = (value, min, max) => Number.isSafeInteger(value) && value>=min && value<=max;
  const validVersion = v => typeof v === 'string' && /^[1-9]\d{0,2}\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.test(v);
  const seconds = () => Math.floor(Date.now()/1000);
  const timing = [1,6,12,24];
  let kind = 'ads', saved, staged, dirty = false, loading = false;
  const equal = (a,b) => Object.keys(a).every(key=>a[key]===b[key]) && Object.keys(a).length===Object.keys(b).length;
  const display = (key,v) => typeof v==='boolean' ? (v ? 'On' : 'Off') :
    key.endsWith('At') ? (v ? new Date(v*1000).toLocaleString() : '—') : (v || '—').toString();

  function validate(data,group) {
    if (!data || data.schema!==1 || !validInt(data.revision,1,999999999)) return false;
    if (group==='ads') return flags.every(k=>typeof data[k]==='boolean') &&
      validInt(data.videosPerRefill,1,3) && validInt(data.playsPerRefill,1,10);
    if (typeof data.enabled!=='boolean') return false;
    if (!data.enabled) return data.minimumVersion==='' && data.issuedAt===0 && data.expiresAt===0;
    return validVersion(data.minimumVersion) && validInt(data.issuedAt,1,4102444800) &&
      validInt(data.expiresAt,1,4102531200) && timing.includes((data.expiresAt-data.issuedAt)/3600);
  }

  function decode(source, group) {
    if (source.length>1024 || /[^\x09\x0A\x0D\x20-\x7E]|\\/.test(source)) throw Error('Unexpected bytes');
    const obj = JSON.parse(source);
    const keys=['schema','revision',...fields[group]];
    // Exactly one literal occurrence of each key. No exponent coercion, arrays or nested inputs.
    const entries=source.trim().slice(1,-1).split(',');
    if (!validate(obj, group) || entries.length!==keys.length || Object.keys(obj).length!==keys.length ||
        !entries.every(part=>{
          const pair = part.split(':');
          if (pair.length!==2) return false;
          const name=pair[0].trim();
          return keys.some(k=>name===JSON.stringify(k) && pair[1].trim()===JSON.stringify(obj[k]));
        })) throw Error('Unexpected settings');
    return obj;
  }
  async function read(group, head=false) {
    const file=group+'.json';
    const uri=head ? repo+file+'?ref=main' : './'+file;
    const result=await fetch(uri,{cache:'no-store',credentials:'omit',redirect:'error',
      signal:AbortSignal.timeout(9500),referrerPolicy:'no-referrer',
      headers:{Accept:head?'application/vnd.github.raw+json':'application/json'}});
    if(result.status!==200 || (!head && !/^application\/json(;|$)/i.test(result.headers.get('Content-Type')||''))) {
      throw Error('Settings unavailable');
    }
    if(Number(result.headers.get('Content-Length'))>1024) throw Error('File too large');
    return decode(await result.text(),group);
  }
  function addRow(root, title, value) {
    const row=document.createElement('div');
    const term=document.createElement('dt'), desc=document.createElement('dd');
    term.textContent=title;
    desc.textContent=value;
    row.append(term,desc);
    root.append(row);
  }
  function draft() {
    const common={schema:1,revision:saved.revision};
    if(kind==='ads') {
      for(const id of flags) common[id]=$(id).checked;
      for(const id of counts) common[id]=Number($(id).value);
    } else {
      common.enabled=$('enabled').checked;
      common.minimumVersion=common.enabled?$('minimumVersion').value.trim():'';
      common.issuedAt=common.enabled?seconds():0;
      common.expiresAt=common.enabled?common.issuedAt+3600*Number($('lifetime').value):0;
      if (common.enabled && saved.enabled && !$('available').checked &&
          common.minimumVersion===saved.minimumVersion &&
          common.expiresAt-common.issuedAt===saved.expiresAt-saved.issuedAt) return {...saved};
    }
    return common;
  }
  function draw() {
    const d=draft(), list=$('summary');
    dirty=!equal(d,saved);
    $('slots').disabled=!$('adsEnabled').checked;
    $('terms').disabled=!$('refillAds').checked;
    $('target').disabled=!$('enabled').checked;
    list.replaceChildren();
    let issue='';
    if(kind==='ads'){
      const starts=d.adsEnabled && d.refillAds;
      const lives=d.adsEnabled && d.reviveAds;
      const banners=d.adsEnabled && d.pauseBanners;
      const noun=(n,s)=>n+' '+s+(n===1?'':'s');
      $('effect').textContent=starts? noun(d.playsPerRefill,'play')+' for '+noun(d.videosPerRefill,'video'):'Unlimited free starts';
      $('explain').textContent=starts?(d.videosPerRefill>1?'One tap starts the set. Players can stop and keep completed steps.':'A completed ad unlocks the next set of starts.'):'No video is needed to replay a free game.';
      addRow(list,'Play refills',starts?'On':'Off');
      addRow(list,'Revive',lives?'One video or Plus':'Plus only');
      addRow(list,'Pause banner',banners?'On':'Off');
      $('detail').textContent='A refill already in progress keeps its terms. Turning off ads preserves unspent plays.';
      if(!validate(d,kind)) issue='Check both refill counts.';
    } else {
      const active = d.enabled && d.expiresAt>seconds();
      $('effect').textContent=active?(dirty?'Proposed minimum':'Minimum published'):d.enabled?'Expired':'No minimum';
      $('explain').textContent='Players below the minimum are asked to update only when a compatible version is available in their App Store.';
      if (d.enabled) {
        addRow(list,'Below version',validVersion(d.minimumVersion)? d.minimumVersion:'Enter a version');
        addRow(list,'Expires locally',display('expiresAt',d.expiresAt));
      }
      addRow(list,'Store unavailable','Allow play');
      addRow(list,'First supported build','3.4.0 (39)');
      $('detail').textContent='An update waits for a safe break in play. If the rule expires or the store check fails, players can continue.';
      if(d.enabled && !validate(d,kind)) issue='Enter a valid App Store version.';
      else if (d.enabled && dirty && !$('available').checked) issue='Check availability before staging.';
    }
    if(saved.revision>=999999999) issue='Revision limit reached.';
    $('diff-status').textContent=issue || (dirty?'Unpublished changes in this tab.':'No pending changes.');
    $('review').disabled=loading || !!issue || !dirty;
    $('reset').disabled=loading || !dirty;
    $('refresh').disabled=loading;
    $('ad-tab').disabled=loading;
    $('update-tab').disabled=loading;
  }
  function loadFields() {
    if(kind==='ads'){
      for(const id of flags) $(id).checked=saved[id];
      for(const id of counts) $(id).value=String(saved[id]);
    } else {
      $('enabled').checked=saved.enabled;
      $('minimumVersion').value=saved.minimumVersion;
      $('lifetime').value=String((saved.expiresAt-saved.issuedAt)/3600||6);
      $('available').checked=false;
    }
    draw();
  }
  function warn(note) {
    const box=$('warning');
    box.hidden=!note;
    box.replaceChildren();
    if(!note) return;
    box.textContent=note;
    const reload=document.createElement('button');
    reload.type='button';
    reload.textContent='Try again';
    reload.addEventListener('click',()=>load(kind));
    box.append(reload);
    box.scrollIntoView({block:'nearest'});
  }
  async function load(group) {
    if(loading || (dirty && !window.confirm('Discard these unpublished changes?'))) return;
    loading=true;
    $('connection').textContent='Reading settings…';
    $('connection').removeAttribute('data-warn');
    $('workspace').inert=true;
    warn('');
    try{
      const next=await read(group);
      saved=next;
      kind=group;
      staged=null;
      for(const name of Object.keys(fields)){
        $(name).hidden=kind!==name;
        $(name==='ads'?'ad-tab':'update-tab').setAttribute('aria-pressed',String(kind===name));
      }
      $('workspace').hidden=false;
      $('connection').textContent=(kind==='ads'?'Ads':'Updates')+' · Published revision '+saved.revision;
      loadFields();
    }catch{
      $('connection').textContent='Could not refresh';
      $('connection').setAttribute('data-warn','true');
      warn('Check the site connection and the selected file. Nothing has been changed.');
    }finally{
      loading=false;
      $('workspace').inert=false;
      if(saved) draw();
    }
  }
  async function review(){
    draw();
    if($('review').disabled) return;
    loading=true;
    $('workspace').inert=true;
    warn('');
    $('diff-status').textContent='Checking the website and GitHub…';
    try {
      const [hosted,current] = await Promise.all([read(kind), read(kind,true)]);
      if(!equal(hosted,saved)||!equal(current,saved)){
        warn('A newer or unpublished revision exists. Refresh when the website and GitHub agree.');
        return;
      }
      const next=draft();
      next.revision++;
      if(!validate(next,kind) || (kind==='update' && next.enabled && !$('available').checked)) return;
      staged=JSON.stringify(next,null,2)+'\n';
      if(!equal(decode(staged,kind), next)) throw Error('Invalid change');
      $('next-rev').textContent=kind+'.json  /  '+saved.revision+' → '+next.revision;
      $('publish-note').textContent=kind==='ads'?'These changes apply to supported builds after refresh.':next.enabled?'Publishing can pause play on supported versions below the minimum. Confirm the release is live before saving on GitHub.':'After refresh, no minimum version will be required.';
      const list=$('delta');
      list.replaceChildren();
      for(const field of fields[kind]) {
        if(next[field]!==saved[field]) addRow(list,labels[field],display(field,saved[field])+' → '+display(field,next[field]));
      }
      $('content').textContent=staged;
      $('content').parentElement.open=false;
      $('copy-state').textContent='';
      $('editor').hidden=true;
      $('editor').removeAttribute('href');
      $('copy').hidden=false;
      $('confirm').showModal();
    }catch{
      staged=null;
      warn('The live file or GitHub revision could not be verified. No handoff was prepared.');
    }finally{
      loading=false;
      $('workspace').inert=false;
      draw();
    }
  }
  async function copy(){
    if(!staged || !$('confirm').open) return;
    const exact=staged,selected=kind;
    const config=decode(exact,selected);
    if(config.enabled && config.expiresAt<=seconds()){
      $('copy-state').textContent='This draft has expired. Review it again.';
      return;
    }
    try{
      await navigator.clipboard.writeText(exact);
      $('copy-state').textContent='Copied. Verify revision '+saved.revision+' before replacing the contents.';
    }catch{
      $('content').parentElement.open=true;
      const r=document.createRange();
      r.selectNodeContents($('content'));
      const selectedText=window.getSelection();
      selectedText.removeAllRanges();
      selectedText.addRange(r);
      $('copy-state').textContent='Copy the selected text manually before opening GitHub.';
    }
    if(staged!==exact || !$('confirm').open || selected!==kind) return;
    $('copy').hidden=true;
    $('editor').href=origin+'/edit/main/fluid-arcade/controls/'+selected+'.json';
    $('editor').hidden=false;
    $('editor').focus();
  }
  for(const [id,max] of [['videosPerRefill',3],['playsPerRefill',10]]){
    for(let i=1;i<=max;i++) $(id).add(new Option(String(i),String(i)));
  }
  $('ad-tab').onclick=()=>{if(kind!=='ads') load('ads')};
  $('update-tab').onclick=()=>{if(kind!=='update') load('update')};
  $('refresh').onclick=()=>load(kind);
  $('reset').onclick=()=>{warn(''); loadFields()};
  $('review').onclick=review;
  $('copy').onclick=copy;
  $('back').onclick=()=>$('confirm').close();
  $('confirm').onclose=()=>{ staged=null; $('editor').removeAttribute('href'); $('review').focus() };
  for(const ctl of document.querySelectorAll('input,select')) {
    ctl.oninput=()=>{
      if(ctl.id==='minimumVersion'||ctl.id==='enabled') $('available').checked=false;
      if(saved && !loading) draw();
    };
  }
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}});
  load('ads');
})();
