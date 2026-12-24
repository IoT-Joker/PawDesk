// Release workstation only. The invitation is passed on stdin, never to cargo
// or command-line arguments. Use a fresh browser profile, never a personal one.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const {setTimeout: sleep} = require('node:timers/promises');
const root = path.resolve(__dirname, '..');
const version = require('../tauri.conf.json').version;
const folder = 'PawDesk-v' + version;
const dist = path.join(root, '.release', 'dist', 'v' + version);
const files = ['PawDesk.exe', 'latest.json'].map(name => path.join(dist, name));

function verifyRelease(links) {
  const [exe, manifest] = files.map(file => fs.readFileSync(file));
  const envelope = JSON.parse(manifest);
  const data = Buffer.from(envelope.signed, 'base64');
  const key = Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),
    Buffer.from(fs.readFileSync(path.join(root,'src','release.pub'),'utf8').trim(),'base64')]);
  if (!crypto.verify(null, data, {key,format:'der',type:'spki'}, Buffer.from(envelope.signature,'base64')))
    throw Error('Invalid release signature');
  const m = JSON.parse(data);
  if (m.product !== 'IoT-Joker/PawDesk' || m.target !== 'windows-x64' || m.file !== 'PawDesk.exe' ||
      m.version !== version || m.size !== exe.length || m.sha256 !== crypto.createHash('sha256').update(exe).digest('hex'))
    throw Error('Release does not match manifest');
  if (!/^https:\/\/ug\.link\/[\w-]+\/filemgr\/collect-invite\/\?id=[a-f0-9]{32}$/.test(links.collect) ||
      !/^https:\/\/ug\.link\/[\w-]+\/filemgr\/share-download\/\?id=[a-f0-9]{32}$/.test(links.share) ||
      !exe.includes(links.share) || exe.includes(links.collect) || exe.includes('collect-invite/?id='))
    throw Error('Check the read-only address in the build');
  console.log('Verified', folder, m.size, m.sha256);
}

async function session(action) {
  const chrome = [process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean)
    .flatMap(base=>['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'].map(p=>path.join(base,p)))
    .find(p=>fs.existsSync(p));
  if (!chrome) throw Error('Install Chrome or Edge on the release workstation');
  const profile = fs.mkdtempSync(path.join(root,'.release','browser-'));
  const browser = spawn(chrome, ['--headless=new','--no-first-run','--no-default-browser-check',
    '--disable-extensions','--disable-background-networking','--disable-sync','--mute-audio',
    '--user-data-dir='+profile,'--remote-debugging-pipe','--window-size=1200,860','--lang=zh-CN','about:blank'],
    {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  const pending = new Map();
  let seq = 0, buffer = '';
  function send(method,params={},sessionId) {
    return new Promise((resolve,reject)=>{
      const id=++seq;
      const timeout=setTimeout(()=>{ pending.delete(id); reject(Error('Timeout '+method)); },15000);
      pending.set(id, msg=>{
        clearTimeout(timeout);
        if (msg.error) reject(Error('Failed '+method));
        else resolve(msg.result);
      });
      browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  browser.stdio[3].on('error',()=>{});
  browser.stdio[4].setEncoding('utf8').on('data',chunk=>{
    buffer+=chunk;
    for(let end;(end=buffer.indexOf('\0'))>=0;) {
      const msg=JSON.parse(buffer.slice(0,end));
      buffer=buffer.slice(end+1);
      if (msg.id) {
        pending.get(msg.id)?.(msg);
        pending.delete(msg.id);
      } else if (msg.method==='Fetch.requestPaused') {
        const {request,requestId}=msg.params;
        const url=new URL(request.url);
        // UGREENlink resolves the share via UGREEN's connection service before
        // redirecting to the browser file manager. Permit only those HTTPS origins.
        const allow=url.protocol==='https:' && (url.hostname==='ug.link'||url.hostname.endsWith('.ug.link')||
          /(^|\.)(ugnas|ugreennas|ugreen|ugreenas)\.(com|cn)$/i.test(url.hostname));
        send(allow?'Fetch.continueRequest':'Fetch.failRequest',allow?{requestId}:{requestId,errorReason:'Aborted'},msg.sessionId)
          .catch(()=>{});
      }
    }
  });
  try {
    await send('Browser.setDownloadBehavior',{behavior:'deny'});
    const targetId=(await send('Target.getTargets')).targetInfos.find(t=>t.type==='page').targetId;
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const page=(name,params)=>send(name,params,sessionId);
    await page('Page.enable');
    await page('Network.enable');
    await page('Network.setCacheDisabled',{cacheDisabled:true});
    await page('Fetch.enable',{patterns:[{urlPattern:'*'}]});
    const evaluate=async(fn,...args)=>{
      const r=await page('Runtime.evaluate',{expression:'('+fn+')(...'+JSON.stringify(args)+')',returnByValue:true});
      if (r.exceptionDetails) throw Error('Unexpected UGREENlink page');
      return r.result.value;
    };
    await action(page,evaluate);
  } finally {
    if (browser.exitCode===null) {
      await send('Browser.close').catch(()=>{});
      for(let i=0;i<30&&browser.exitCode===null;++i) await sleep(100);
      if(browser.exitCode===null) browser.kill();
    }
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:300});
  }
}

async function waitFor(test,seconds=45) {
  const end=Date.now()+seconds*1000;
  while(Date.now()<end) {
    await sleep(350);
    const result=await test();
    if (result) return result;
  }
  throw Error('UGREENlink timeout. Check the folder before retrying.');
}

async function publish(links) {
  const adapter=fs.readFileSync(path.join(root,'src/update/share.js'),'utf8');
  // The share must already have a version folder. Bootstrap a new channel manually.
  const existing=await sessionList(links.share,adapter);
  if (existing.includes(folder)) throw Error('NAS version already exists. Verify it instead of uploading twice.');
  if (!process.argv.includes('--publish')) return;
  await session(async(page,evaluate)=>{
    await page('Page.navigate',{url:links.collect});
    await waitFor(()=>evaluate(()=>{
      const input=document.querySelector('.collectName input[type=text]');
      if (!input || input.value || !document.querySelector('input[type=file]')) return false;
      input.focus();
      return true;
    }));
    await page('Input.insertText',{text:folder});
    await sleep(500);
    if (!await evaluate(name=>document.querySelector('.collectName input')?.value===name,folder))
      throw Error('Unexpected NAS release folder');
    const {root:doc}=await page('DOM.getDocument');
    const {nodeId}=await page('DOM.querySelector',{nodeId:doc.nodeId,selector:'input[type=file]'});
    await page('DOM.setFileInputFiles',{nodeId,files});
    await waitFor(()=>evaluate(()=>{
      const text=document.body.innerText;
      const button=[...document.querySelectorAll('button')].find(e=>e.clientWidth&&!e.disabled&&e.innerText.trim()==='上传');
      if(!text.includes('PawDesk.exe')||!text.includes('latest.json')||!button) return false;
      button.click();
      return true;
    }));
    await waitFor(()=>evaluate(()=>/已上传\s*2\s*\/\s*2/.test(document.body.innerText)),180);
    console.log('UGREENlink accepted both files. Verify using the anonymous share.');
  });
}

async function sessionList(url,adapter) {
  let versions;
  await session(async(page,evaluate)=>{
    await page('Page.navigate',{url});
    await waitFor(async()=>await evaluate(adapter,'open','PawDesk')===true);
    console.log('Opened PawDesk share');
    versions=await waitFor(async()=>{
      const list=await evaluate(adapter,'list','');
      return Array.isArray(list)&&list.length&&list;
    });
    console.log('Existing NAS versions:',versions.join(', '));
  });
  return versions;
}

async function main() {
  const input=JSON.parse(fs.readFileSync(0,'utf8').replace(/^\uFEFF/,''));
  verifyRelease(input);
  if(process.argv.includes('--verify'))return;
  await publish(input);
}
main().catch(e=>{
  console.error('NAS release stopped:',e.message.replace(/https?:\S+/g,'[private address]').slice(0,120));
  process.exitCode=1;
});
