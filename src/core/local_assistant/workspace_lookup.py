"""Resolve a single conversation locally before reading any message bodies."""
import re
from datetime import datetime, timedelta

GROUP_REF = re.compile(r'那个群|这个群|该群|同群|同(?:一(?:个)?|个)群|上个群|刚才的群')
PERSON_REF = re.compile(r'(?<!其)[他她](?!们|人)|对方|这个人|那个人|同一(?:个)?人')
DAY_REF = re.compile(r'那天|当天|那一天|这一天|这天|同一天|同日')
SWITCH = re.compile(r'^(?:那[么就]?|请)?(?:换(?:成|到|为|看|查)?|改(?:看|查|成|为)|再(?:看|查)|只(?:看|查)|同样查)')
COURSE = re.compile(r'作业|课程任务|实验|报告|提交物|截止|更正|延期|(?:上交|要完成|需完成).{0,12}(?:东西|任务|材料)|上交|提交要求|交什么|什么时候交|所有要交|要交的东西|交哪些|补交|改期|取消(?:提交|实验|报告)|要交的|布置.{0,6}任务')
QUOTES = re.compile(r'原话|原文|逐字|说了什么|哪几条|哪一句|最后一[句条]')
FEELING = re.compile(r'感情|感受|感觉|态度|关系|恋爱|表白|好感|性格')
DISCUSSION = re.compile(r'总结|概括|归纳|聊(?:了|过|的)?(?:些)?什么|在聊什么|聊些什么|盘点|回顾|梳理|(?:有关|相关)的(?:讨论|话题)|有什么看点|主要(?:内容|话题)|讨论了什么|群.{0,6}(?:气氛|氛围)|氛围|气氛|相处|互动|球搭子|约球|缺不缺人|约起来|缺人|找.{0,4}球友|感兴趣|兴趣|喜欢.{0,18}(?:看|玩|听)|值得.{0,6}(?:看|关注|参与)|推荐|想参与|有趣|聊得怎么样')
# Intent grammar identifies a request to select relevant material; the subject is open-ended.
SEMANTIC = re.compile(r'(?:我想|想要|需要|想|帮我)(?:找|买|收|挑|选|看看)|(?:挑|选|推荐|找|列出).{0,8}(?:一|两|几|[1-9])(?:条|段|个|处)(?!原话|原文|引文)|(?:有没有|有无|是否有)(?:人|谁|适合|值得)|出售|转让|求购|出手|(?:卖|收|买).{1,15}(?:用过|二手)|能用来|用(?:途是|来)|用于|在出售|找.{1,8}搭子')
MEMBER_STYLE = re.compile(r'说话(?:方式|风格|特点|习惯)|表达(?:风格|习惯|方式|特点)|发言(?:风格|习惯|特点)|措辞|口气|语气|口吻|性格|什么样的人')
OMIT = re.compile(r'附件|文件|导出|所有(?:的)?群|全部群|所有课|各个群|跨群|分别|比较|对比|画像|设置|记住|名单|不要.{0,6}私聊|排除私聊')

def action_text(text):
    return re.sub(r'(?:值得(?:我|我们)?|该|需要|应当|应该)记住的|比较(?=喜欢|感兴趣|有趣|值得)','',text)

def small_number(value):
    if value.isdigit():return int(value)
    return {'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10}.get(value)

def day_range(text, now):
    """One day or an explicit inclusive range, in the caller's Beijing timezone."""
    dates = []
    for m in re.finditer(r'(?<!\d)(?:(\d{4})[-年/])?(\d{1,2})[-月/](\d{1,2})日?(?!\d)', text):
        try:
            dates.append(datetime(int(m[1] or now.year), int(m[2]), int(m[3]), tzinfo=now.tzinfo))
        except ValueError:
            return None
    if len(dates) > 2 or (len(dates) == 2 and not re.search(r'至|到|[~～—–]|\d\s*-\s*\d{4}-',text)):
        return None
    if not dates:
        span=re.search(r'(?:最近|过去|近|这(?!一天))([一二两三四五六七八九十]|\d{1,2})天|(?:最近|近|过去)一周',text)
        if span:
            length=small_number(span[1]) if span[1] else 7
            if length:
                latest=now.replace(hour=0,minute=0,second=0,microsecond=0)
                dates=[latest-timedelta(days=length-1),latest]
    if not dates:
        relative = re.findall(r'今天|昨天|前天', text)
        if len(set(relative)) != 1:return None
        dates = [now.replace(hour=0,minute=0,second=0,microsecond=0)-timedelta(days=['今天','昨天','前天'].index(relative[0]))]
    if dates[-1]<dates[0]:return None
    label=dates[0].date().isoformat()
    if dates[-1]!=dates[0]:label+=' 至 '+dates[-1].date().isoformat()
    return {'date':label,'start':int(dates[0].timestamp()),'end':int((dates[-1]+timedelta(days=1)).timestamp())}

def interest_terms(intent):
    if re.search(r'没(?:有)?(?:特定|指定|明确)兴趣|不限兴趣',intent):return []
    match=re.search(r'(?:我(?:主要|尤其|特别)?对)(.{1,80}?)(?:比较|特别|很)?感兴趣|(?:我(?:尤其|特别|比较)?(?:喜欢|关注|想参加|想找)|我的兴趣是)\s*([^。，；！？\n]{1,60})',intent)
    subject=(match[1] or match[2]) if match else ''
    # Expand descriptions only in semantic questions. Literal/count questions never use these terms.
    sports=re.search(r'羽毛球|篮球|足球|排球|乒乓球|网球|球搭子|球友|约球|打球|球场',subject or intent)
    mods=re.search(r'模组|数据包|mod\b|(?:原版|游戏).{0,12}(?:加|增|改|扩展).{0,10}(?:内容|玩法|机制)|(?:加|改|扩展).{0,8}(?:原版|游戏).{0,8}玩法',subject or intent,re.I)
    if sports:return list(dict.fromkeys([sports[0],'约球','打不打','场地','缺人','差一','拼场','来打']))
    if mods:return ['模组','数据包','mod','整合包','扩展包','插件','原版玩法']
    focus=re.match(r'(.+?)(?:相关|有关|方面)(?:的|上|内容|讨论|话题|$)',subject)
    return [v.strip(' 「」“”‘’《》') for v in re.split(r'、|[，,]|和|以及|或(?:者)?',focus[1] if focus else subject) if v.strip(' 「」“”‘’《》')][:8]

def member_label(conn,account,target):
    sender=target.get('sender')
    if not sender or target.get('kind')!='group':return ''
    cached=conn.execute("""SELECT coalesce(nullif(trim(m.card),''),nullif(trim(m.nickname),'')) label
        FROM conversations c JOIN qq_group_members m ON m.account_id=c.account_id AND m.group_qq=c.peer_qq
        WHERE c.id=? AND c.account_id=? AND c.peer_qq<>'' AND ? IN (m.qq,m.uid) AND label IS NOT NULL LIMIT 1""",
        (target['id'],account,sender)).fetchone()
    if cached:return cached[0]
    day=target.get('day')
    within=' AND sent_at>=? AND sent_at<?' if day else ''
    params=(account,target['id'],sender,*((day['start'],day['end']) if day else ()))
    msg=conn.execute("SELECT sender_name FROM messages WHERE account_id=? AND conversation_id=? AND platform='qq' AND ? IN (sender_qq,sender_key) AND trim(sender_name)<>''"+within+" ORDER BY sent_at DESC,id DESC LIMIT 1",params).fetchone()
    return msg[0] if msg else sender

def changed_scope(conn,account,question,fixed,last,now):
    change=re.fullmatch(r'查询范围：(群聊|私聊)「([^」\n]+)」；日期：([^\n；]+?)(?:；成员：([^\n；]+))?。\n(.*)',question,re.S)
    if not change:return None
    kind='group' if change[1]=='群聊' else 'c2c'
    day=day_range(change[3],now);name=change[2]
    rows=conn.execute("SELECT id,title,kind,peer_qq FROM conversations WHERE platform='qq' AND account_id=? AND kind=? AND ? IN (title,display_name,peer_qq,peer_uid) AND (?='' OR id=?)",(account,kind,name,fixed,fixed)).fetchall()
    if len(rows)!=1 or not day:
        return {'clarification':'请核对查询范围，填写唯一会话名称或账号，以及有效日期。','pending':{'request':question,'kind':kind,'day':day}}
    row=rows[0];extra=change[5].strip();member=change[4]
    if member:
        people=conn.execute("""SELECT coalesce(nullif(sender_qq,''),sender_key) FROM messages
            WHERE account_id=? AND conversation_id=? AND ? IN (sender_name,sender_key,sender_qq)
            UNION SELECT coalesce(nullif(qq,''),uid) FROM qq_group_members
            WHERE account_id=? AND group_qq=? AND group_qq<>'' AND ? IN (card,nickname,qq,uid)""",
            (account,row['id'],member,account,row['peer_qq'],member)).fetchall()
        if kind!='group' or len(people)!=1:return {'clarification':'请填写所选群成员的唯一账号或昵称。','pending':{'request':question,'kind':kind,'day':day,'id':row['id']}}
        member=people[0][0]
    if extra=='沿用上一个问题。' and last and last['kind']==kind:
        base={**last,'id':row['id'],'title':row['title'],'day':day}
        if member:base.update(sender=member,request='分析这位成员在所选日期的表达风格。')
        if not member and base.get('sender') and last['id']!=row['id']:
            return {'clarification':'请补充新群中要查看的成员昵称或账号。','pending':{'request':'分析这位成员的说话方式。','need_member':True,'id':row['id'],'kind':kind,'day':day}}
        request=base.get('request','概括所选范围的聊天。')
        if last.get('title'):request=request.replace(last['title'],row['title'])
        if last.get('day'):request=request.replace(last['day']['date'],day['date'])
        base['request']=request
        return base
    if extra=='沿用上一个问题。':return {'clarification':'请填写在新范围要查的问题。','pending':{'request':question,'kind':kind,'day':day,'id':row['id']}}
    resolved=resolve_lookup(conn,account,kind_text(kind)+'「'+name+'」 '+day['date']+'。'+extra,[kind],row['id'],None,None,now,verified_sender=member)
    if not resolved:
        if kind=='group':resolved={'id':row['id'],'title':row['title'],'kind':kind,'day':day,'mode':'discussion','request':extra,'interests':interest_terms(extra),'semantic':bool(SEMANTIC.search(extra))}
        else:return {'clarification':'请补充在这个私聊范围想查的事项。','pending':{'request':extra,'kind':kind,'day':day,'id':row['id']}}
    if member and resolved.get('id'):resolved['sender']=member
    return resolved

def kind_text(kind):
    return '只看群聊' if kind=='group' else '只看私聊'

def resolve_lookup(conn, account, question, kinds, fixed, last, pending, now, scope_only=False, verified_sender=None):
    # A clarification may supply just a name/date. A new full question starts its own task.
    day=day_range(question,now)
    invalid_day=not day and re.search(r'(?<!\d)\d{4}[-年/]\d{1,2}[-月/]\d{1,2}',question)
    answer=pending and len(question)<130 and not re.search(r'换个话题|另外|另一个问题|[？?]|怎么|是什么|有哪些|查一下|帮我',question) and not (DISCUSSION.search(question) or MEMBER_STYLE.search(question) or COURSE.search(question) or FEELING.search(question) or QUOTES.search(question))
    if pending and not answer and (GROUP_REF.search(question) or DAY_REF.search(question)) and pending.get('id'):
        last={'kind':pending['kind'],'id':pending['id'],'day':pending.get('day'),'mode':'','sender':pending.get('sender','')}
    original=pending['request'] if answer else question
    text=original+'\n'+question if answer else question
    exporting=bool(re.search(r'导出|整理成|保存为',text) and re.search(r'逐字|原封不动|原话|原文',text) and not re.search(r'问答|问我的|问过|筛选|只要|问题和|含[「“‘]',text))
    policy_text=action_text(text)
    if not scope_only and OMIT.search(re.sub(r'文件|导出','',policy_text) if exporting else policy_text):return {}
    if re.search(r'所有私聊|全部私聊|各个联系人|所有(?:的)?群|全部群|各个群|跨群|每个群|所有课',text):return {}
    if re.search(r'换个话题|另一个问题|其他事情|另外一件事',question):last=None

    group_ref=GROUP_REF.search(text)
    person_ref=PERSON_REF.search(text)
    day_ref=DAY_REF.search(text)
    switching=bool(SWITCH.search(question) and last)
    kind='group' if group_ref or re.search(r'群聊|课群|课程群',text) else 'c2c' if re.search(r'私聊|私信|联系人|单聊',text) else None
    if answer:kind=kind or pending.get('kind')
    if pending and day and FEELING.search(question) and not kind and pending.get('kind')=='c2c':answer=True;kind='c2c';original=pending['request'];text=original+'\n'+question
    if '群' in question and kind!='c2c':kind='group'
    if switching and not kind and (FEELING.search(text) or QUOTES.search(text) or len(question.strip())<=40):kind=last['kind']
    refers=bool(day_ref or group_ref or person_ref or switching or (last and re.search(r'还是|仍然|沿用|同样|继续看|改看',question)) or (last and day and re.fullmatch(r'(?:那|再看|再查|改为|换成)?[\d年月日/ .昨天今前-]+(?:呢)?[？?。]?',question)))
    same_entity=bool(person_ref or group_ref or re.search(r'同(?:一个|一|个)(?:联系人|会话)|刚才这个|还是这个',question))
    if refers and last and (last['kind']=='group' or same_entity or switching or day and len(question.strip())<=20) and not kind:
        kind=last['kind']
    mode=('course' if COURSE.search(text) else 'relationship' if FEELING.search(text) else 'quotes' if QUOTES.search(text) or re.search(r'含|包含|关键词|逐条|出现|提到|提过|提及|检索|精确查找',text) else 'summary' if re.search(r'总结|概括|关注|有趣',text) else '')
    explicit_terms=re.findall(r'[「“‘\'\"《]([^」”’\'\"》\n]{1,200})[」”’\'\"》]',question)
    keyword_request=bool(re.search(r'包含|含|关键词|提(?:到|过|及)|出现|检索|查找',question))
    if re.search(r'说话方式|表达风格|说话风格|表达习惯|措辞|口气|口吻|语气',text) and not exporting:mode='style'
    if fixed and mode=='summary' and not day:return {}
    if exporting:mode='export'
    elif re.search(r'(?:我|本人).{0,9}最后.{0,12}(?:发|消息)|最后.{0,5}(?:我|本人).{0,5}发',question) and re.search(r'几点|时间|何时',question):mode='last_outgoing'
    elif re.search(r'多少条|总条数|几条消息|消息数|消息(?:的)?总数|一共几条',question) and not keyword_request:mode='count'
    elif re.search(r'最后(?:的)?(?:一条|一则|消息)|最晚(?:的)?(?:消息|一条)|末条',question) and re.search(r'时间|几点|什么时候',question):mode='latest'
    if mode in ('count','latest') and last and re.search(r'同|这个|该群|刚才|那个|那天|当天',question):
        refers=True
        if same_entity or last['kind']=='group':kind=kind or last['kind']
    implicit=last and last.get('kind')=='group' and not kind and not re.search(r'换|改看|另一个|其他群|私聊|联系人|「|」',question) and (DISCUSSION.search(question) or SEMANTIC.search(question) or COURSE.search(question))
    if implicit:
        kind='group';refers=True
    if not mode and refers and last:mode=last.get('mode','')
    if not mode and (DISCUSSION.search(text) or SEMANTIC.search(text)):mode='summary'
    if not mode and re.search(r'说了什么|说过什么|几点发|最后发',question):mode='quotes'
    if not scope_only and not mode and not (DISCUSSION.search(text) or SEMANTIC.search(text) or MEMBER_STYLE.search(text) or group_ref or day_ref or re.fullmatch(r'(?:他|她|对方|那个人)(?:呢|怎么样)?[？?。]*',question.strip())):return {}
    # Only resolve private aliases when this request explicitly grants that scope,
    # or the user specifically refers to the preceding private lookup.
    allowed=[kind] if kind and (kind in kinds or kind=='c2c' and (refers and last and last['kind']==kind or answer and pending.get('kind')=='c2c')) else kinds
    rows=conn.execute(f"""SELECT id,kind,title,display_name,peer_qq,peer_uid FROM conversations
        WHERE account_id=? AND platform='qq' AND kind IN ({','.join('?' for _ in allowed)})""",(account,*allowed)).fetchall()
    def aliases(row):
        return [v for v in (row['title'],row['display_name'],row['peer_qq'],row['peer_uid']) if v]
    # A short title embedded in a longer title is not a second named conversation.
    name_text=re.sub(r'(?:包含|含有?|关键词(?:为|是)?|提到|提过|提及|出现过?)[\s「“‘\'\"]+[^」”’\'\"]+[」”’\'\"]',' ',question)
    spans=[]
    for row in rows:
        for value in set(aliases(row)):
            if len(value)==1 and value not in explicit_terms and question.strip()!=value:continue
            for match in re.finditer(re.escape(value),name_text):
                spans.append((match.start(),match.end(),row['id']))
    visible={cid for start,end,cid in spans if not any(
        left<=start and end<=right and right-left>end-start for left,right,_ in spans)}
    matches=[r for r in rows if r['id'] in visible]
    if fixed:matches=[r for r in matches if r['id']==fixed] or [r for r in rows if r['id']==fixed]
    if len(matches)>1:
        named=[r for r in matches if set(explicit_terms).intersection(aliases(r))]
        if named:matches=named
    if len(matches)>1:
        numbered=[r for r in matches if any(r[k] and r[k] in question for k in ('peer_qq','peer_uid'))]
        if numbered:matches=numbered
    quoted=re.findall(r'[「“]([^」”]+)[」”]',question)
    literal=re.search(r'(?:包含|含有?|关键词|提到|出现过)[\s「“‘\'\"]+([^」”’\'\"]+)[」”’\'\"]',question)
    unknown_named=bool(any(not literal or v!=literal[1] for v in quoted) and not matches and not fixed)
    if (DISCUSSION.search(text) or MEMBER_STYLE.search(text)) and group_ref and not switching and not re.search(r'(?:群名|群聊|换到|查看)[「“]',question):unknown_named=False
    if keyword_request and explicit_terms and (same_entity or fixed) and len(explicit_terms)==1:unknown_named=False
    if not matches and not unknown_named and (not switching or same_entity or re.search(r'(?:改看|换成|改查)\s*\d{4}[-年]',question)):
        fallback=pending.get('id') if answer else last['id'] if refers and last and kind==last['kind'] else None
        if fallback:matches=[r for r in rows if r['id']==fallback]
    target=matches[0] if len(matches)==1 else None
    if not day:day=day_range(original,now) if answer else None
    if not day and answer:day=pending.get('day')
    if not day and not invalid_day and last and (implicit and target and target['id']==last['id'] or day_ref or switching or same_entity and (mode in ('count','latest','export') or last.get('sender') and person_ref)):day=last.get('day')
    # Ignore broad questions and ordinary unscoped conversation.
    if not (matches or unknown_named or group_ref or day_ref or person_ref or answer or switching):return {}
    if not target or invalid_day or (day_ref and not day):
        missing=[]
        if not target:missing.append('群名或群号' if kind=='group' or group_ref else '私聊联系人或账号' if kind=='c2c' or person_ref else '会话名称或编号')
        if invalid_day or day_ref and not day:missing.append('具体日期')
        prompt='请补充'+'和'.join(missing)+'。'
        if len(matches)>1:prompt='有多个匹配会话，请补充唯一的群号或联系人账号。'
        return {'clarification':prompt,'pending':{'request':original,'id':target['id'] if target else None,'day':day,'kind':kind or ('c2c' if person_ref and mode=='relationship' else None)}}
    if scope_only:
        return {'id':target['id'],'day':day,'kind':'group','mode':'discussion'} if day and target['kind']=='group' else {}
    sender=verified_sender or '';intent=text
    if mode=='discussion' and not day:return {'clarification':'请补充要查看的日期。','pending':{'request':original,'kind':target['kind'],'id':target['id'],'day':None}}
    if target['kind']=='group' and day and mode not in ('count','latest','last_outgoing','export'):
        intent=text
        for alias in sorted(aliases(target),key=len,reverse=True):
            intent=intent.replace(alias,' ')
        member_style=MEMBER_STYLE.search(intent)
        if member_style or DISCUSSION.search(intent) or SEMANTIC.search(intent):
            # Scope markers, quoted evidence and an assignment in the group title are not query terms.
            literal_task=keyword_request and (re.search(r'含|包含|关键词|出现|条数|多少条',intent) or any(v not in aliases(target) for v in explicit_terms) and re.search(r'提到|提过|提及',intent))
            course_task=COURSE.search(intent) and re.search(r'布置|截止|提交要求|什么时候交|何时交|哪些作业|有什么作业|作业要求|课程任务|所有作业|全部作业|补交|改期',intent)
            if not literal_task and not course_task:
                mode='discussion'
                if member_style and not verified_sender:
                    where="account_id=? AND platform='qq' AND conversation_id=?"
                    members=conn.execute(f"SELECT DISTINCT sender_qq,sender_key,sender_name FROM messages WHERE {where}",(account,target['id'])).fetchall()
                    def mentions(value,where):
                        return bool(value and (re.search(r'(?<!\d)'+re.escape(value)+r'(?!\d)',where) if value.isdigit() else value in where))
                    exact={m['sender_qq'] or m['sender_key'] for m in members if any(mentions(v,question) for v in (m['sender_qq'],m['sender_key']))}
                    named=exact or {m['sender_qq'] or m['sender_key'] for m in members if any(mentions(v,intent) for v in m)}
                    if not named and last and last.get('id')==target['id'] and last.get('sender') and person_ref:named={last['sender']}
                    if len(named)==1:sender=named.pop()
                    elif named or not re.search(r'整个群|大家|整体|全群|群里的人|群成员们',intent):
                        return {'clarification':'请补充这位群成员的唯一账号或群内昵称。','pending':{'request':original,'id':target['id'],'day':day,'kind':'group','need_member':True}}
        elif mode=='discussion' and last and last['id']==target['id'] and person_ref:
            sender=last.get('sender','')
        elif mode=='course' and not COURSE.search(intent):
            mode='quotes' if QUOTES.search(intent) or keyword_request else ''
    if not mode:return {}
    if mode=='style' and target['kind']!='c2c':return {}
    terms=[v for v in explicit_terms if v not in aliases(target)] if keyword_request and mode!='discussion' else []
    literal=terms[-1] if len(set(terms))==1 else ''
    if not literal and keyword_request:
        plain=re.search(r'(?:含有?|包含)([^\s，。]{1,20}?)(?:二字|两字|一词|这个词)',question)
        if plain:literal=plain[1]
    if literal and mode not in ('discussion','course','count','latest','export','last_outgoing'):
        intent=re.sub(r'[「“‘\'\"][^」”’\'\"]+[」”’\'\"]','',question)
        if not re.search(r'分析|概括|态度|感情|说话方式|语气|口吻|性格',intent):mode='quotes'
    if literal and re.search(r'条数|多少条|几条|消息数|多少[次条]',question) and not re.search(r'原话|原文|列出|列全|列举|时间|几点|说明|截止',question):
        mode='matches_count'
    sample=re.search(r'(?:最多|至多|举|列举|给出|列出|举出)\s*([一二两三四五六七八九十]|\d{1,2})\s*(?:条|句|例)',question)
    limit=small_number(sample[1]) if sample else None
    topic=''
    if answer and pending.get('need_term') and not literal:literal=question.strip(' 「」“”‘’。')
    if not literal and mode=='quotes':
        subject=re.search(r'(考试|测验|开会|会议|答辩|放假|报名)(?:的)?(?:通知|安排|时间|要求)',question)
        if subject:topic=subject[1]
        elif fixed and not day and not keyword_request:return {}
        elif not (day and re.search(r'全部|所有|逐条|逐字|最后一|说了什么',question)):
            return {'clarification':'请补充要查的关键词或具体事项。','pending':{'request':original,'id':target['id'],'day':day,'kind':target['kind'],'need_term':True}}
    if mode=='export' and not day:return {}
    if not day and re.search(r'上周|本周|上月|最近.{0,3}天|\d{1,4}[-年/月]\d{1,2}',question) and mode not in ('summary','relationship'):
        return {'clarification':'请补充要查的起止日期。','pending':{'request':original,'id':target['id'],'day':None,'kind':target['kind']}}

    if mode in ('count','latest') and last and not day and target['id']==last['id']:day=last.get('day')
    interests=interest_terms(intent) if mode=='discussion' else []
    return {'semantic':bool(mode=='discussion' and SEMANTIC.search(intent)),'interests':interests,'id':target['id'],'kind':target['kind'],'title':target['title'],'day':day,'mode':mode,'literal':literal,'topic':topic,'limit':limit,'sender':sender,
            'request':original if not (switching and original==question and last and not (COURSE.search(question) or FEELING.search(question) or QUOTES.search(question))) else last.get('request',question)}
