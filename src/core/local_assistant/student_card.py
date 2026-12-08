"""Conservative, local extraction from the group card itself only."""

import re


_HAN = r'[\u4e00-\u9fff]{2,4}'
_LABELLED_NAME = r'(?:[\u4e00-\u9fff]{2,4}|[\u4e00-\u9fff]{1,8}·[\u4e00-\u9fff]{1,8})'
_ID = r'(?=[A-Za-z0-9]{5,20}$)(?=[A-Za-z0-9]*[0-9])[A-Za-z0-9]+'
_SURNAMES = set('王李张刘陈杨黄赵吴周徐孙马朱胡郭何林高罗郑梁谢宋唐许韩冯邓曹彭曾萧田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦傅方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严武戴莫孔向汤常温康施文牛樊葛邢安齐易乔伍庞颜倪庄聂章鲁岳翟殷单欧阳司')
_COMPOUND = ('欧阳', '司马', '上官', '诸葛', '东方', '皇甫', '尉迟', '公孙', '慕容', '司徒', '司空', '夏侯')


def parse_student_card(card: str | None) -> tuple[str, str]:
    """Return (name, student ID), leaving missing or conflicting fields empty.

    Unlabelled names require 2–4 Han characters and a common surname; explicit
    姓名 also accepts other surnames and two Han name parts joined by ·. IDs are 5–20 ASCII alphanumerics with
    at least one digit. These are format candidates, not verified identities.
    """
    if not isinstance(card, str) or not card.strip():
        return '', ''
    # Keep other explicit labels attached to their values, so their numbers stay excluded.
    text = re.sub(r'(姓名|学号|QQ号?|电话|手机号|手机|账号|昵称)\s*[:：]?\s*',
                  r' \1:', card.strip(), flags=re.IGNORECASE)
    names, ids = set(), set()
    for token in re.split(r'[\s,，;；/|_、（）()【】\[\]—–-]+', text):
        label, sep, value = token.partition(':')
        if sep:
            if label == '姓名' and re.fullmatch(_LABELLED_NAME, value):
                names.add(value)
            elif label == '学号' and re.fullmatch(_ID, value):
                ids.add(value)
            continue
        match = re.fullmatch(r'(' + _HAN + r')([A-Za-z0-9]+)', token)
        reverse = re.fullmatch(r'([A-Za-z0-9]+)(' + _HAN + r')', token)
        if match:
            name, student_id = match.groups()
        elif reverse:
            student_id, name = reverse.groups()
        else:
            name, student_id = token, token
        if re.fullmatch(_HAN, name) and (name[0] in _SURNAMES or name.startswith(_COMPOUND)):
            names.add(name)
        if re.fullmatch(_ID, student_id):
            ids.add(student_id)
    return (next(iter(names)) if len(names) == 1 else '',
            next(iter(ids)) if len(ids) == 1 else '')
