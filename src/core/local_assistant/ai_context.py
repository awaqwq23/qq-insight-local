"""Verified local summaries. Exact queries always use the original message index."""
import json,re
from .ai_prompts import encode
from .ai_compression import pack
from .errors import CoreError
SMALL_CONTEXT_BYTES=16000


def normalize_summary_result(result,messages):
    """Bind compact summaries to their source conversations without model-generated citations."""
    if not isinstance(result,dict) or 'items' in result:return result,None
    groups={m['conversation_id'] for m in messages}
    if 'summaries' in result:
        summaries=result['summaries']
        if not isinstance(summaries,list) or len(summaries)>1000:raise CoreError('AI_OUTPUT_INVALID','上下文总结须为会话总结数组。')
        by_group={}
        for entry in summaries:
            if not isinstance(entry,dict) or not isinstance(entry.get('conversation_id'),str) or entry['conversation_id'] not in groups:raise CoreError('AI_EVIDENCE_INVALID','总结会话不属于本次已读取来源。')
            cid=entry['conversation_id'];text=entry.get('summary')
            if cid in by_group or not isinstance(text,str) or not text.strip():raise CoreError('AI_OUTPUT_INVALID','会话总结须非空且不能重复。')
            by_group[cid]=text
    elif isinstance(result.get('summary'),str) and len(groups)==1:
        by_group={next(iter(groups)):result['summary']}
    else:raise CoreError('AI_OUTPUT_INVALID','多个来源会话须分别提供简短总结。')
    if sum(len(v) for v in by_group.values())>100000:raise CoreError('AI_OUTPUT_INVALID','上下文总结内容过大，未保存此结果。')
    combined=next(iter(by_group.values())) if len(by_group)==1 else '\n'.join(f'{cid}: {text}' for cid,text in by_group.items())
    return {'summary':combined,'items':[]},by_group


def candidates(conn,account_id,selected,reuse_key=None,min_savings=0):
    hashes={m['id']:m['content_hash'] for m in selected};used=set();found=[]
    # shortcut: newest 300 summaries per lookup; add a coverage index if large histories require it.
    for row in conn.execute("SELECT * FROM ai_contexts WHERE account_id=? ORDER BY (feature='context') DESC,updated_at DESC LIMIT 300",(account_id,)):
        if reuse_key is not None and row['reuse_key']!=reuse_key:continue
        covered=json.loads(row['hashes_json'])
        if not covered or set(covered).issubset(used) or any(hashes.get(key)!=value for key,value in covered.items()):continue
        result=json.loads(row['result_json'])
        if not isinstance(result,dict) or not isinstance(result.get('summary'),str) or not isinstance(result.get('items'),list):continue
        texts=[result['summary'],*[str(v.get('body','')) for field in ('items','people_memory','group_memory') for v in (result.get(field,[]) if isinstance(result.get(field,[]),list) else []) if isinstance(v,dict)]]
        opaque=set(re.findall(r'(?<![A-Za-z0-9_])p\d+(?![A-Za-z0-9_])','\n'.join(texts)))
        if any(not any(m.get('sender_name')==alias or re.search(r'(?<![A-Za-z0-9_])'+re.escape(alias)+r'(?![A-Za-z0-9_])',m.get('text','')) for m in selected if m['id'] in covered) for alias in opaque):continue
        safe=True
        for field in ('items','people_memory','group_memory'):
            values=result.get(field,[])
            if not isinstance(values,list):safe=False;break
            for value in values:
                if not isinstance(value,dict) or not isinstance(value.get('evidence_ids'),list) or any(not isinstance(key,str) or key not in covered for key in value['evidence_ids']):safe=False;break
        if not safe:continue
        original=pack([m for m in selected if m['id'] in covered and m['id'] not in used],'off',True)[0]
        saved=len(encode(original).encode())-len(encode(result).encode())
        if min_savings is not None and saved<=min_savings:continue
        found.append({**dict(row),'hashes':covered,'result':result,'estimated_saved_bytes':saved});used.update(covered)
    return found,used


def save(conn,account_id,conversation_id,feature,reuse_key,messages,result,stamp,digest):
    if not messages:return
    hashes={m['id']:m['content_hash'] for m in messages}
    key=digest([account_id,feature,reuse_key,hashes])
    conn.execute('''INSERT INTO ai_contexts VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
                    result_json=excluded.result_json,updated_at=excluded.updated_at''',
                 (key,account_id,conversation_id,feature,reuse_key,encode(hashes),encode(result),stamp,stamp))
