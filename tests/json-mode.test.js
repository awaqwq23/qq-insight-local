const assert=require('node:assert/strict');
const {generate}=require('../src/desktop/main/model-gateway');
const profile={id:'third-party-json',provider:'openai-compatible',baseUrl:'https://synthetic-gateway.test/v1',model:'synthetic',protocol:'chat'};
const request={system:'只返回JSON',user:'合成问题',json_mode:true,max_tokens:512};
const ok=()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"action":"finish","answer":"合成回答"}'}}],usage:{prompt_tokens:1,completion_tokens:1}}));
async function call(overrides={},fetchImpl){return generate({profile:{...profile,...overrides},apiKey:'synthetic',request,fetchImpl});}
(async()=>{
 await call({},async(url,input)=>{assert.deepEqual(JSON.parse(input.body).response_format,{type:'json_object'});return ok();});
 let retries=0;
 await call({id:'unsupported',model:'unsupported'},async(url,input)=>{const body=JSON.parse(input.body);if(retries++===0){assert.ok(body.response_format);return new Response(JSON.stringify({error:{param:'response_format',message:'Unsupported parameter: response_format'}}),{status:400});}assert.equal(body.response_format,undefined);return ok();});assert.equal(retries,2);
 await call({id:'unsupported',model:'unsupported'},async(url,input)=>{assert.equal(JSON.parse(input.body).response_format,undefined);return ok();});
 await call({id:'unsupported',model:'different-model'},async(url,input)=>{assert.ok(JSON.parse(input.body).response_format);return ok();});
 for(const [status,message] of [[401,'response_format unsupported'],[403,'response_format unsupported'],[500,'response_format unsupported'],[400,'invalid request']]){
  let attempts=0;await assert.rejects(call({id:'failure-'+status+message},async()=>{attempts++;return new Response(JSON.stringify({error:{message}}),{status});}));assert.equal(attempts,1,'only explicit unsupported-field rejection may retry');
 }
 let attempts=0;await assert.rejects(call({id:'network-failure'},async()=>{attempts++;throw new Error('synthetic network failure');}));assert.equal(attempts,1);
 console.log('JSON mode passed: third-party chat, explicit unsupported-field fallback, scoped cache and no replay on unrelated failures.');
})().catch(error=>{console.error(error);process.exitCode=1;});
