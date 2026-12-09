const settingsUI={page:'models',kind:'text',textDirty:false,textVersion:0,providerManuallySet:false};

const modelProvidersByHost = new Map([
 ['api.deepseek.com', 'deepseek'],
 ['api.anthropic.com', 'anthropic'],
 ['api.minimaxi.com', 'minimax'],
 ['api.minimax.chat', 'minimax'],
 ['api.minimax.io', 'minimax'],
 ['api.openai.com', 'openai'],
]);

function inferModelProvider(value){
 try {
  const url = new URL(value.trim());
  if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
   return modelProvidersByHost.get(url.hostname);
  }
 } catch {}
}

function markTextModelEdited(){
 settingsUI.textVersion++;
 settingsUI.textDirty = true;
 $('#model-edit-status').textContent = '有未保存修改';
}

function openOnboarding(){
 const dialog = $('#onboarding-dialog');
 if (dialog.open) return;
 showOnboardingStep(0);
 dialog.showModal();
}

function showOnboardingStep(index){
 const dialog = $('#onboarding-dialog');
 const steps = dialog.querySelectorAll('[data-onboarding-step]');
 dialog.dataset.step = index;
 steps.forEach((step, position) => { step.hidden = position !== index; });
 $('#onboarding-progress').textContent = `第 ${index + 1} 步 / 共 ${steps.length} 步`;
 $('#onboarding-prev').disabled = index === 0;
 $('#onboarding-next').textContent = index === steps.length - 1 ? '开始使用' : '下一步';
}

function bindOnboarding(){
 const dialog = $('#onboarding-dialog');
 const step = () => Number(dialog.dataset.step);
 $('#open-onboarding').addEventListener('click', openOnboarding);
 $('#onboarding-close').addEventListener('click', () => dialog.close());
 $('#onboarding-skip').addEventListener('click', () => dialog.close());
 $('#onboarding-prev').addEventListener('click', () => showOnboardingStep(step() - 1));
 $('#onboarding-next').addEventListener('click', () => {
  if (step() + 1 === dialog.querySelectorAll('[data-onboarding-step]').length) dialog.close();
  else showOnboardingStep(step() + 1);
 });
 dialog.addEventListener('close', async () => {
  try {
   adoptSettings(await window.qqInsight.saveSettings({ onboardingCompleted: true }));
  } catch (error) {
   toast(errorMessage(error), 'error');
  }
 });
 dialog.querySelectorAll('[data-onboarding-target]').forEach(button => button.addEventListener('click', () => {
  const target = button.dataset.onboardingTarget;
  dialog.close();
  if (target === 'workspace-agent') {
   showView(target);
   $('#workspace-agent-question').focus();
   return;
  }
  showView('settings');
  showSettingsPage(target);
  if (target === 'models') {
   showAPIKind('text');
   $('#model-base-url').focus();
  } else {
   $('#import-demo-database').focus();
  }
 }));
}

function hideSettingKeys(){
 document.querySelectorAll('[data-toggle-key]').forEach(button=>{
  const field=document.getElementById(button.dataset.toggleKey);
  if(field)field.type='password';
  button.textContent='显示';button.setAttribute('aria-pressed','false');button.setAttribute('aria-label','显示新输入的 API Key');
 });
}

function showSettingsPage(page){
 if(!['models','usage','data'].includes(page))return;
 settingsUI.page=page;hideSettingKeys();
 document.querySelectorAll('[data-settings-panel]').forEach(panel=>panel.hidden=panel.dataset.settingsPanel!==page);
 document.querySelectorAll('[data-settings-tab]').forEach(button=>{
  if(button.dataset.settingsTab===page)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
 });
}

function showAPIKind(kind){
 if(!['text','vision','speech'].includes(kind))return;
 settingsUI.kind=kind;hideSettingKeys();
 $('#analysis-api-card').hidden=kind!=='text';$('#media-api-card').hidden=kind==='text';
 document.querySelectorAll('[data-media-form]').forEach(form=>form.closest('.media-model-card').hidden=form.dataset.mediaForm!==kind);
 document.querySelectorAll('[data-api-kind]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.apiKind===kind)));
 document.querySelectorAll('.profile-tab').forEach(button=>button.classList.toggle('active',kind==='text'&&button.dataset.profileId===state.editingModelProfileId));
}

function updateAPISettingsSummary(){
 for(const kind of ['vision','speech']){
  const profile=state.settings?.mediaProfiles?.[kind];
  $(`#api-${kind}-state`).textContent=profile?.hasApiKey&&profile?.model?'已配置 · '+profile.model:'待配置';
  const badge=document.querySelector(`[data-media-form="${kind}"]`)?.closest('.media-model-card').querySelector('.api-status-badge');
  if(badge)badge.textContent=profile?.hasApiKey&&profile?.model?'已配置':'待配置';
 }
 const profile=currentModelProfile();
 if(profile){
  $('#model-editor-title').textContent=profile.name||'新配置';
  $('#model-active-state').textContent=profile.id===state.settings?.activeModelProfileId?'当前使用':'未启用';
 }
}

function canLeaveModelProfile(){
 return !settingsUI.textDirty||window.confirm('当前文字配置有未保存修改。放弃修改并切换配置？');
}

document.addEventListener('DOMContentLoaded',()=>{
 document.querySelectorAll('[data-settings-tab]').forEach(button=>button.addEventListener('click',()=>showSettingsPage(button.dataset.settingsTab)));
 document.querySelectorAll('[data-api-kind]').forEach(button=>button.addEventListener('click',()=>showAPIKind(button.dataset.apiKind)));
 document.addEventListener('click',event=>{
  const button=event.target.closest('[data-toggle-key]');if(!button)return;
  const field=document.getElementById(button.dataset.toggleKey);if(!field)return;
  const visible=field.type==='password';field.type=visible?'text':'password';button.textContent=visible?'隐藏':'显示';button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',(visible?'隐藏':'显示')+'新输入的 API Key');
 });
 $('#analysis-api-card').addEventListener('input',markTextModelEdited);
 $('#analysis-api-card').addEventListener('change',markTextModelEdited);
 bindOnboarding();
 $('#model-search').addEventListener('input',()=>{state.modelCatalog.page=0;renderModelCatalog();});
 showSettingsPage('models');showAPIKind('text');
});
