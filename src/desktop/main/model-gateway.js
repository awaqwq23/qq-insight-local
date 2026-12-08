const { createHash } = require('node:crypto');
const {officialPrice}=require('./official-pricing');
const {limitsFor}=require('./model-limits');
const {readResponses,responseText}=require('./responses-parser');

// Gateways that route one key to several wire protocols and require a client session id.
const OPENCODE_HOST=/(?:^|\.)opencode\.ai$/i;
// Remember the protocol a gateway accepted so later segments skip the rejected one.
const acceptedProtocol=new Map();
// Remember a gateway that only accepts the newer output-limit parameter name.
const acceptedMaxKey=new Map();
const unsupportedJsonMode=new Set();
const protocolKey=profile=>`${profile?.id||''}|${profile?.baseUrl||''}|${profile?.model||''}`;

function modelDescriptor(profile) {
  return { id: profile.id, provider: profile.provider, model: profile.model,
    endpoint_hash: createHash('sha256').update(profile.baseUrl+(profile.protocol==='responses'?'|responses':'')).digest('hex'),pricing:officialPrice(profile),limits:limitsFor(profile) };
}
function failure(code, message, extra = {}) { return Object.assign(new Error(message), { code, ...extra }); }

// Only short identifier tokens may leave the process; provider prose can echo prompts.
function identifier(value) {
  const text=String(value??'').trim();
  return /^[A-Za-z0-9_.\-]{1,40}$/.test(text) ? text : '';
}

function opencodeSessionId(profile,request) {
  const explicit=String(request?.session_id||'').replace(/[^A-Za-z0-9_.:-]/g,'').slice(0,120);
  if(explicit)return explicit;
  // Stable fallback per configuration so routing and prompt caching stay warm across restarts.
  return createHash('sha256').update(`opencode-session|${profile.baseUrl||''}|${profile.model||''}`).digest('hex').slice(0,32);
}

// Reads a rejected response once and keeps only whitelisted identifiers plus matched patterns.
async function describeFailure(response) {
  const detail={ status:response.status,message:'',type:'',code:'',param:'' };
  try {
    const value=await response.json();
    const error=value?.error;
    if(error&&typeof error==='object'){
      detail.type=identifier(error.type);detail.code=identifier(error.code);detail.param=identifier(error.param);
      detail.message=String(error.message||'');
    }else if(typeof error==='string')detail.message=error;
    if(!detail.message)detail.message=String(value?.message||value?.base_resp?.status_msg||(typeof value?.detail==='string'?value.detail:'')||'');
    if(!detail.type)detail.type=identifier(value?.type)||identifier(value?.code);
  } catch {}
  detail.message=detail.message.slice(0,2000);
  detail.marks=[detail.type,detail.code].filter(Boolean).join('/');
  const marks=detail.marks+' '+detail.message;
  detail.protocolUnsupported=/ModelProtocolUnsupported|does not support this protocol|protocol is not supported/i.test(marks);
  detail.maxTokensUnsupported=/max_completion_tokens/i.test(marks)&&/max_tokens/i.test(marks);
  detail.outputLimit=/\b(?:max_tokens|max_output_tokens|max_completion_tokens)\b[^\n]{0,80}?must be between\s+1\s+and\s+(\d+)/i.exec(detail.message);
  detail.jsonModeUnsupported=/response_format|json_object/i.test(detail.param+' '+marks)&&/unsupported|not support|unknown|unrecognized|not (?:permitted|allowed)|invalid (?:parameter|argument)/i.test(marks);
  detail.sessionRequired=/MissingSessionID|x-opencode-session/i.test(marks);
  detail.modelUnknown=/model_not_found|unknown model|invalid model|model not found|模型不存在|不支持的模型/i.test(marks);
  detail.context=/maximum context length (?:is|of)\s*(\d+)|max(?:imum)?[_ ]context[_ ](?:length|tokens)\D{0,12}(\d+)|上下文(?:长度)?(?:限制|上限)\D{0,12}(\d+)/i.exec(detail.message);
  detail.tpm=/\bTPM[_ -]*(?:limit|max|限制|限额|上限)\D{0,8}(\d+)|tokens per min(?:ute)?\D{0,20}limit\D{0,8}(\d+)/i.exec(detail.message);
  return detail;
}

function httpFailure(detail,{status}) {
  const suffix=detail.marks?`（服务标识：${detail.marks}）`:'';
  const outputLimit=Number(detail.outputLimit?.[1]);
  if([400,422].includes(status)&&outputLimit>=1&&outputLimit<=1000000)return failure('MODEL_OUTPUT_LIMIT',`模型接口拒绝了单段输出额度：该接口最多允许 ${outputLimit.toLocaleString('zh-CN')} Token。请在“预算与用量”降低单段输出额度，并核对模型高级设置中的输出上限。`,{knownNotSent:true,outputLimit,providerType:detail.marks});
  if(detail.sessionRequired)return failure('MODEL_SESSION_REQUIRED','该网关要求每个会话携带会话标识（x-opencode-session）。请求已按网关要求附带标识；若仍被拒绝，多半是该模型未在当前套餐开放，或网关临时路由异常，请改用同一网关的其他模型或稍后重试。请求已被拒绝，未产生用量。',{knownNotSent:true,providerType:detail.marks});
  if(detail.protocolUnsupported)return failure('MODEL_PROTOCOL_UNSUPPORTED','该模型不支持当前的请求协议（Chat Completions / Responses / Messages），已尝试自动切换仍被拒绝；请在“高级设置 → 文字请求协议”中切换，或改用该网关在同一协议下提供的模型。',{knownNotSent:true,providerType:detail.marks});
  if(detail.maxTokensUnsupported)return failure('MODEL_PARAM_UNSUPPORTED','该模型不接受 max_tokens 参数（新版模型需要 max_completion_tokens），已尝试自动修正仍被拒绝；请核对模型名称是否正确。',{knownNotSent:true,providerType:detail.marks});
  if(detail.modelUnknown)return failure('MODEL_NOT_FOUND','模型名称不存在，或当前密钥没有该模型的权限；请核对模型 ID 的大小写与套餐列表。'+suffix,{knownNotSent:true,providerType:detail.marks});
  const descriptions = { 400: '模型或请求参数不兼容，请检查模型名称及图像开关', 401: 'API Key 无效', 403: '当前密钥没有该模型权限', 404: '模型名称或接口路径不存在', 429: '接口限流或服务额度不足' };
  return failure('MODEL_HTTP_ERROR', `模型接口 HTTP ${status}：${descriptions[status] || '服务暂时不可用'}。${suffix}`,{knownNotSent:[400,404,422].includes(status),providerType:detail.marks});
}

function rateLimitFailure(detail,response) {
  const retry=response.headers?.get('retry-after');const seconds=retry&&Number(retry);
  const delay=Number.isFinite(seconds)&&seconds>0?seconds*1000:retry?Date.parse(retry)-Date.now():60000;
  const body=detail.marks+' '+detail.message;
  const tpmLimit=detail.tpm&&Number(detail.tpm.slice(1).find(Boolean));
  const rateKind=/TPM|tokens per min/i.test(body)?'tpm':/RPM|requests per min/i.test(body)?'rpm':/quota|balance|insufficient|余额|用尽|不足/i.test(body)?'quota':/context|上下文/i.test(body)?'context':/concurr|并发/i.test(body)?'concurrency':/moderation|content.filter|安全|审核|敏感/i.test(body)?'content':'unknown';
  return failure('MODEL_RATE_LIMIT',rateKind==='quota'?'接口返回服务额度不足（HTTP 429），请检查服务额度或更换有额度的配置；这不是已确认的上下文超限，已完成分段保留。':'接口限流；TPM 与上下文限制不同，请降低每段读取量或等待额度恢复。',{rateKind,knownNotSent:true,retryAfterMs:Math.min(300000,Math.max(1000,Number.isFinite(delay)&&delay>0?delay:60000)),tpmLimit:tpmLimit>0&&tpmLimit<=10000000?tpmLimit:null});
}

async function generate({ profile, apiKey, request, signal, timeoutMs = request?.max_tokens>8192?1800000:120000, fetchImpl = globalThis.fetch }) {
  request={...request,max_tokens:Math.min(16384,request.max_tokens)};
  if (!apiKey || !profile?.model) throw failure('MODEL_REQUIRED', '请在设置中保存可用的 API Key 和模型名称。', { knownNotSent: true });
  let base;
  try { base = new URL(profile.baseUrl); } catch { throw failure('MODEL_URL_INVALID', '模型接口地址无效。', { knownNotSent: true }); }
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password) throw failure('MODEL_URL_INVALID', '模型接口地址无效。', { knownNotSent: true });
  if (signal?.aborted) throw failure('AI_CANCELLED', '已取消分析。', { knownNotSent: true });
  const anthropic = profile.provider === 'anthropic';
  const opencodeHost = OPENCODE_HOST.test(base.hostname);
  // Only OpenAI-shaped requests take part in protocol negotiation; Messages keeps its own shape.
  const opencode = opencodeHost && !anthropic;
  const images = request.images || [];
  const content = [{ type: 'text', text: request.user }];
  for (const image of images) {
    if (!/^data:image\/(png|jpeg|gif|webp);base64,/.test(image.data_url)) throw failure('IMAGE_FORMAT', '图像模型仅接受 PNG、JPEG、GIF 或 WebP。', { knownNotSent: true });
    content.push({ type: 'text', text: `图片来源消息 ${image.message_id}，media_index=${image.media_index}` });
    if (anthropic) {
      const [, mime, data] = image.data_url.match(/^data:([^;]+);base64,(.+)$/);
      content.push({ type: 'image', source: { type: 'base64', media_type: mime, data } });
    } else content.push({ type: 'image_url', image_url: { url: image.data_url, detail: 'low' } });
  }
  const root = profile.baseUrl.replace(/\/+$/, '');
  const configured = anthropic ? 'messages' : profile.protocol === 'responses' ? 'responses' : 'chat';
  let protocol = configured;
  if (opencode) protocol = acceptedProtocol.get(protocolKey(profile)) || configured;
  let maxTokensKey = anthropic ? 'max_tokens' : acceptedMaxKey.get(protocolKey(profile)) || 'max_tokens';
  const headers = anthropic
    ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${apiKey}` };
  if (opencodeHost) headers['x-opencode-session'] = opencodeSessionId(profile, request);

  function compose(target) {
    const responses=target==='responses', messages=target==='messages';
    const maxKey=messages?'max_tokens':maxTokensKey;
    const endpoint = `${root}/${responses ? 'responses' : messages ? 'messages' : 'chat/completions'}`;
    const body = responses?{model:profile.model,instructions:request.system,input:[{role:'user',content:content.map(item=>item.type==='text'?{type:'input_text',text:item.text}:{type:'input_image',image_url:item.image_url.url,detail:'low'})}],max_output_tokens:request.max_tokens,store:false,stream:true,reasoning:{effort:'low'}}:messages
      ? { model: profile.model, max_tokens: request.max_tokens, system: request.system, messages: [{ role: 'user', content: images.length ? content : request.user }] }
      : { model: profile.model, [maxKey]: request.max_tokens, stream: false,
        messages: [{ role: 'system', content: request.system }, { role: 'user', content: images.length ? content : request.user }] };
    if(target==='chat'){
      // JSON mode is explicit; negotiate an unsupported optional field once below.
      if(request.json_mode===true&&!unsupportedJsonMode.has(protocolKey(profile)+'|chat'))body.response_format={type:'json_object'};
      if(/(?:^|\.)maas\.aliyuncs\.com$|(?:^|\.)dashscope\.aliyuncs\.com$/.test(base.hostname)) body.enable_thinking = false;
      if(base.hostname==='api.deepseek.com')body.thinking={type:'disabled'};
      // This exact Shanghai model was live-checked with the documented DeepSeek switch.
      if(base.hostname==='discovery-api.intern-ai.org.cn'&&profile.model==='deepseek-v4-pro-0813')body.thinking={type:'disabled'};
      const minimax=['api.minimaxi.com','api.minimax.io','api.minimax.cn'].includes(base.hostname);
      if(minimax){body.reasoning_split=true;if(profile.model==='MiniMax-M3')body.thinking={type:'disabled'};}
    }
    return { endpoint, body };
  }

  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response;
  const requestStartedAt=new Date().toISOString();
  try {
    let jsonModeRetried=false,protocolRetried=false,maxKeyRetried=false;
    for (let round = 0; round < 4; round += 1) {
      const attempt = compose(protocol);
      response = await fetchImpl(attempt.endpoint, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(attempt.body), redirect: 'error', signal: combined });
      if (response.ok) {
        if (opencode && protocol !== configured) acceptedProtocol.set(protocolKey(profile), protocol);
        if (!anthropic && maxTokensKey !== 'max_tokens') acceptedMaxKey.set(protocolKey(profile), maxTokensKey);
        break;
      }
      const detail = await describeFailure(response);
      if(response.status===429)throw rateLimitFailure(detail,response);
      if([400,422].includes(response.status)&&detail.jsonModeUnsupported&&attempt.body.response_format&&!jsonModeRetried){
        unsupportedJsonMode.add(protocolKey(profile)+'|chat');jsonModeRetried=true;continue;
      }
      // Only retry when the gateway names the exact mismatch; never guess on generic 400s.
      if (!anthropic) {
        if (detail.protocolUnsupported&&!protocolRetried) { protocolRetried=true;protocol = protocol === 'responses' ? 'chat' : 'responses'; continue; }
        if (detail.maxTokensUnsupported&&!maxKeyRetried) { maxKeyRetried=true;maxTokensKey = 'max_completion_tokens'; continue; }
      }
      if([400,413,422].includes(response.status)&&(detail.context||/context_length_exceeded|context window|too many tokens|上下文.*(?:超出|超过)/i.test(detail.message))){
        const limit=Number(detail.context?.slice(1).find(Boolean));
        throw failure('MODEL_CONTEXT_LIMIT','请求超过模型上下文限制，请降低读取量。',{contextLimit:limit>=2048&&limit<=10000000?limit:null,knownNotSent:true});
      }
      throw httpFailure(detail, { status: response.status });
    }
    if (!response?.ok) throw failure('MODEL_HTTP_ERROR', '模型接口未返回可用结果。');
    let payload;
    if(protocol==='responses')payload=await readResponses(response,combined);
    else{const text=await response.text();if(text.length>2*1024*1024)throw failure('MODEL_RESPONSE_TOO_LARGE','模型返回过大，未收录。');try{payload=JSON.parse(text);}catch{throw failure('MODEL_RESPONSE_INVALID','模型接口未返回有效JSON。');}}
    const responses=protocol==='responses';
    const usage = { input_tokens: anthropic||responses ? payload.usage?.input_tokens : payload.usage?.prompt_tokens,
      output_tokens: anthropic||responses ? payload.usage?.output_tokens : payload.usage?.completion_tokens,
      cached_tokens: anthropic ? payload.usage?.cache_read_input_tokens || 0 : payload.usage?.prompt_tokens_details?.cached_tokens ?? payload.usage?.prompt_cache_hit_tokens ?? 0,
      seconds:payload.usage?.seconds,request_started_at:requestStartedAt,
      request_id: String(payload.id || response.headers?.get('x-request-id') || '').slice(0, 160) };
    if (anthropic && Number.isInteger(usage.input_tokens)) usage.input_tokens += (payload.usage.cache_read_input_tokens || 0) + (payload.usage.cache_creation_input_tokens || 0);
    const writeDetails=anthropic?payload.usage?.cache_creation:payload.usage?.input_tokens_details||payload.usage?.prompt_tokens_details;
    const writes=anthropic?payload.usage?.cache_creation_input_tokens:writeDetails?.cache_creation_tokens??writeDetails?.cache_write_tokens;
    if(Number.isInteger(writes)&&writes>=0){usage.cache_write_1h_tokens=writeDetails?.ephemeral_1h_input_tokens||0;usage.cache_write_tokens=Math.max(0,writes-usage.cache_write_1h_tokens);}
    if(responses)usage.cached_tokens=payload.usage?.input_tokens_details?.cached_tokens||0;
    if(Number.isInteger(usage.output_tokens)&&usage.output_tokens>16384)throw failure('MODEL_OUTPUT_LIMIT','模型接口返回的输出用量超过本程序16384 Token上限，结果未保存；请核对接口是否遵守输出限制。',{usage});
    const stop = responses?(payload.status==='completed'?'stop':payload.incomplete_details?.reason==='max_output_tokens'?'length':payload.status):anthropic ? payload.stop_reason : payload.choices?.[0]?.finish_reason;
    const refusal = responses ? payload.output?.some(item=>item.content?.some(part=>part.type==='refusal')) : !!payload.choices?.[0]?.message?.refusal;
    const filtered = ['refusal','content_filter','safety'].includes(stop) || payload.incomplete_details?.reason==='content_filter' || ['content_filter','content_policy_violation'].includes(payload.error?.code);
    if(refusal||filtered)throw failure('MODEL_REFUSED','模型服务明确拒绝了这次请求，分析未完成。',{usage});
    if (!['stop', 'end_turn', 'stop_sequence'].includes(stop)) {
      const limit=request.max_tokens,used=usage.output_tokens;
      const message=stop==='length'||stop==='max_tokens' ? `模型在本次 ${limit} Token 输出额度内未完成，回复被截断。`
        : stop==null ? `模型接口缺少正常结束标记。${Number.isInteger(used)?`本次输出 ${used} / ${limit} Token。`:''}未保存不完整回复。`
        : '模型接口返回了非成功终态，分析未完成。';
      throw failure('MODEL_INCOMPLETE',message,{usage});
    }
    let result = responses?responseText(payload):anthropic ? payload.content?.filter(item => item.type === 'text').map(item => item.text).join('\n') : payload.choices?.[0]?.message?.content;
    const minimax=protocol==='chat'&&['api.minimaxi.com','api.minimax.io','api.minimax.cn'].includes(base.hostname);
    if(minimax&&typeof result==='string')result=result.replace(/^\s*<think>[\s\S]*?<\/think>\s*/i,'');
    if (typeof result !== 'string' || !result.trim()) throw failure('MODEL_EMPTY', '模型没有返回可用分析内容。', { usage });
    return { result, usage };
  } catch (error) {
    if (signal?.aborted) throw failure('AI_CANCELLED', '已取消分析；已发出的请求用量可能待核对。');
    if (timeout.aborted) throw failure('MODEL_TIMEOUT', '模型请求超时，保留已完成分块，可稍后继续。');
    if (error.code?.startsWith('MODEL_') || error.code === 'IMAGE_FORMAT') throw error;
    throw failure('MODEL_NETWORK', '无法连接模型接口，请检查网络和接口地址。');
  }
}

module.exports = { generate, modelDescriptor };
