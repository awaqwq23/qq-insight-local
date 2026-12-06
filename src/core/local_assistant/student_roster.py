"""Answer whole-group student roster requests directly from the local snapshot."""
import re
from itertools import islice

from .errors import CoreError
from .member_cache import cache_info
from .roster import historical_member_rows
from .student_card import parse_student_card


def roster_target(question):
    """Return a group selector/options, '' for the open group, or None for general chat."""
    if '学号' not in question or not re.search('姓名|名字|名单|叫什么', question):
        return None
    # Recognize a whole-roster request with a named group and optional source note.
    compact=re.sub(r'\s+','',question).strip('，,。！？?!')
    request,note=compact,''
    parenthetical=re.fullmatch(r'(.+?)[（(](.+)[）)]',compact)
    if parenthetical:request,note=parenthetical.groups()
    named=re.fullmatch(r'(?:请)?(?:帮我|给我)?(?:收集下|收集一下|收集|整理出|整理|提取|查找|查询|查看|列出)?(.+?群)(?:的)?(?:所有|全体|全部)(?:群)?成员(?:的)?学号(?:和|及|与)?姓名',request)
    if named:
        selector=named[1]
        if selector in ('本群','当前群','这个群','该群'):selector=''
        numeric=re.fullmatch(r'(?:QQ)?(?:群)?([1-9][0-9]{4,19})群?',selector,re.I)
        if numeric:selector=numeric[1]
        source=''
        if note:
            origin=re.fullmatch(r'(?:可以|可)?(?:从|在)(.+?群)(?:的)?(?:群备注|备注|群名片|名片)(?:里|中)?(?:查到|找到|查|找|读取|获取)',note)
            if not origin:return None
            source=origin[1]
            if source in ('另一个群','其他群','其它群','别的群'):source=''
        return {'target':selector,'cross_group':bool(note),'source':source}
    text = re.sub(r'[\s，,。！？?!（）：:()、【】]+', '', question)
    group = re.search(r'(?:QQ群|群号?|群聊)([1-9][0-9]{4,19})(?![0-9])|(?<![0-9])([1-9][0-9]{4,19})(?:的?QQ群|的?群)', text, re.I)
    if group:
        text = text[:group.start()] + text[group.end():]
    # Consume only whole-roster wording. A person's name, a filter, a negation
    # or a separate request must stay on the normal conversation path.
    remaining = re.sub(
        r'请问|请|帮我|给我|麻烦|一下|把|将|查找|查询|查出来|查出|查看|查一下|查|找出来|找出|找|列出来|列出|列一下|列|'
        r'整理出|整理|读取|提取|获取|显示|看看|看|汇总|统计|告诉我|我想知道|我想要|'
        r'当前群聊|当前群|这个群|该群|本群|群聊|群里|群内|群的|QQ群|群名片|名片|群备注|备注|群成员|群|'
        r'所有人|所有|全体|全部|每一位|每位|每个人|每个|大家|成员|同学们|同学|学生|人员|人|'
        r'姓名|名字|叫什么|学号|名单|分别|是什么|是多少|有哪些|各自|分批读取|分批读|分批|直接|'
        r'的|中|里|从|按|根据|和|以及|及|与|跟|对应|一览|表格|表', '', text)
    if remaining:
        return None
    return (group[1] or group[2]) if group else ''


def student_roster(service, conn, account_id, context):
    fixed = context.get('conversation_id', '')
    selection=context['student_card_target']
    target=selection.get('target','') if isinstance(selection,dict) else selection
    cross=isinstance(selection,dict) and selection.get('cross_group',False)
    if cross and fixed:
        raise CoreError('SCOPE_NOT_ALLOWED','本群“问 AI”只读取当前群。请打开左侧“问 AI”，写明目标群和需要参考的其他群后再查询。')
    if 'group' not in context['allowed_kinds']:
        raise CoreError('SCOPE_NOT_ALLOWED', '请在目标群的聊天或全局对话中查询群名片。')
    if not fixed and not target:
        raise CoreError('GROUP_REQUIRED', '请在问题中写出群号，或打开目标群后再问。')
    groups = conn.execute(
        """SELECT * FROM conversations WHERE account_id=? AND platform='qq' AND kind='group'
           AND (?='' OR id=?) AND (?='' OR peer_qq=? OR title=? OR display_name=?) LIMIT 2""",
        (account_id, fixed, fixed, target, target,target,target)).fetchall()
    if len(groups) != 1:
        raise CoreError('GROUP_REQUIRED', '当前范围内无法唯一定位这个群，请核对群号或打开目标群再问。')
    group = groups[0]
    source_group=''
    if cross and selection.get('source'):
        origin=selection['source']
        number=re.fullmatch(r'(?:QQ)?(?:群)?([1-9][0-9]{4,19})群?',origin,re.I)
        if number:origin=number[1]
        sources=conn.execute("SELECT peer_qq FROM conversations WHERE account_id=? AND platform='qq' AND kind='group' AND (peer_qq=? OR title=? OR display_name=?) LIMIT 2",(account_id,origin,origin,origin)).fetchall()
        if len(sources)!=1 or not sources[0]['peer_qq']:raise CoreError('GROUP_REQUIRED','无法唯一定位要参考的群，请在“问 AI”问题中填写该群的准确群号。')
        source_group=sources[0]['peer_qq']
    try:
        info = cache_info(service, account_id, group['id'], conn=conn)
    except CoreError as error:
        if error.code != 'MEMBER_CACHE_MISSING':
            raise
        members = ({'qq':row[2],'uid':row[3],'card':row[5]} for row in historical_member_rows(conn, account_id, group))
        source = '本机缺少成员缓存，仅列已导入记录中的历史发言者，可能含已退群成员。'
    else:
        members = (dict(row) for row in conn.execute(
            'SELECT qq,uid,card FROM qq_group_members WHERE account_id=? AND group_qq=? ORDER BY identity_key',
            (account_id, info['group_qq'])))
        expected = info['expected_count'] or '未知'
        source = f"本地成员缓存 {info['count']} 人，群资料人数 {expected}。{info['note']}"

    lines = []
    matched = batches = 0
    while page := list(islice(members, 100)):
        batches += 1
        for member in page:
            card=member['card'];name,number=parse_student_card(card);notice=''
            if cross:
                candidates=conn.execute("""SELECT m.card FROM qq_group_members m WHERE m.account_id=? AND m.group_qq<>?
                    AND (?='' OR m.group_qq=?)
                    AND EXISTS (SELECT 1 FROM conversations c WHERE c.account_id=m.account_id AND c.platform='qq' AND c.kind='group' AND c.peer_qq=m.group_qq)
                    AND ((?<>'' AND m.qq=?) OR (?<>'' AND m.uid=?))
                    AND (?='' OR m.qq='' OR m.qq=?) AND (?='' OR m.uid='' OR m.uid=?)""",
                    (account_id,group['peer_qq'],source_group,source_group,member['qq'],member['qq'],member['uid'],member['uid'],member['qq'],member['qq'],member['uid'],member['uid']))
                names={name} if name else set();numbers={number} if number else set();found=False
                for candidate in candidates:
                    found=True;other_name,other_number=parse_student_card(candidate['card'])
                    if other_name:names.add(other_name)
                    if other_number:numbers.add(other_number)
                conflict=len(names)>1 or len(numbers)>1
                name=next(iter(names)) if len(names)==1 and not conflict else ''
                number=next(iter(numbers)) if len(numbers)==1 and not conflict else ''
                notice='（匹配名片存在姓名或学号冲突，待核对）' if conflict else '（其他群未找到确切QQ/UID匹配）' if not found else ''
            if name and number:
                matched += 1
            line = f"{len(lines) + 1}. {name or '姓名待核对'} · {number or '学号待核对'}"
            if not name or not number:
                raw = ' '.join((card or '').split())
                line += f'（名片：{raw}）' if raw else '（空名片）'
            line+=notice
            lines.append(line)
    heading = f"群 {group['peer_qq'] or group['title']} · 按群名片整理\n{source}"
    if cross:heading+='\n仅按同账号确切QQ/UID核对'+('指定群的' if source_group else '其他已导入群的')+'成员名片；缺失缓存或过期名片可能留下未匹配项。'
    summary = f'共读取 {len(lines)} 人，识别出姓名和学号 {matched} 人，待核对 {len(lines) - matched} 人。'
    if not lines:
        summary += '请在 QQ 打开群成员列表并加载后，在 QQ Insight 更新记录。'
    return '\n'.join([heading, summary, '', *lines]), {'member_count': len(lines), 'batches': batches}
