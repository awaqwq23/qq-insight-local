const {app,BrowserWindow,ipcMain}=require('electron');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
app.whenReady().then(async()=>{
 const events=[];
 let opened=0;
 ipcMain.on('diagnostics:event',(_event,...args)=>events.push(args));
 ipcMain.handle('diagnostics:open',()=>{opened++;return true;});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qq-diagnostics-'));
 const fixture=path.join(dir,'index.html');
 const script=pathToFileURL(path.join(__dirname,'../src/desktop/renderer/diagnostics.js')).href;
 fs.writeFileSync(fixture,`<!doctype html><script src="${script}"></script><body></body>`);
 const win=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'../src/desktop/preload/preload.js')}});
 try{
  await win.loadFile(fixture);
  await win.webContents.executeJavaScript(`
   window.qqInsight.reportDiagnostic('synthetic-private-text');
   window.qqInsight.reportDiagnostic({kind:'script-error',message:'synthetic-private-text'});
   setTimeout(()=>{throw new Error('synthetic-private-text');},0);
   Promise.reject(new Error('synthetic-private-text'));
   const image=new Image();image.src='file:///__qq_synthetic_missing_image__.png';document.body.append(image);
  `);
  const deadline=Date.now()+5000;
  while(events.length<3&&Date.now()<deadline) await new Promise(resolve=>setTimeout(resolve,20));
  assert.deepEqual(events.map(args=>args[0]).sort(),['resource-error','script-error','unhandled-rejection']);
  assert.ok(events.every(args=>args.length===1));
  await win.webContents.executeJavaScript('window.qqInsight.openDiagnostics()');
  assert.equal(opened,1);
  console.log('renderer diagnostics: context-isolated main-world errors, resource failures, rejections and fixed IPC passed');
 }finally{
  win.destroy();fs.rmSync(dir,{recursive:true,force:true});app.quit();
 }
}).catch(error=>{console.error(error);app.exit(1);});
