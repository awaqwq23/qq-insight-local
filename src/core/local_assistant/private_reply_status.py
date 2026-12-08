"""Exact, bounded metadata for explicitly authorized private-chat reply checks."""
from .ai import integer
from .errors import CoreError


def private_reply_status(conn, service, account_id, context, args):
    if 'c2c' not in context.get('allowed_kinds', []):
        raise CoreError('SCOPE_NOT_ALLOWED', '本轮未授权读取私聊。')
    start, end = args.get('start'), args.get('end')
    limit, offset = args.get('limit', 50), args.get('offset', 0)
    if not integer(start, 0, 9999999999) or not integer(end, 0, 9999999999) or end <= start:
        raise CoreError('INVALID_PARAMS', '须提供准确的start/end Unix秒范围，结束不含；使用本轮requested日期边界，不用最近记录日期替代。')
    if not integer(limit, 1, 100) or not integer(offset, 0, 1000000):
        raise CoreError('INVALID_PARAMS', '会话分页无效。')
    ids = sorted(service._self_ids(conn, account_id))
    marks = ','.join('?' for _ in ids)
    own = f"(m.direction='outgoing' OR m.sender_qq IN ({marks}) OR m.sender_key IN ({marks}))"
    where = "m.account_id=? AND m.platform='qq' AND c.account_id=? AND c.platform='qq' AND c.kind='c2c'"
    params = [*ids, *ids, account_id, account_id]
    if context.get('conversation_id'):
        where += ' AND c.id=?'
        params.append(context['conversation_id'])
    # Keep system records in coverage/latest import time, but never treat them as a reply.
    scope = f"""WITH scoped AS (
      SELECT m.id,m.conversation_id,c.title,m.sent_at,
        CASE WHEN m.direction='system' THEN 'system' WHEN {own} THEN 'outgoing'
             WHEN m.direction='incoming' THEN 'incoming' ELSE 'unknown' END direction
      FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE {where}
    ), period AS (SELECT * FROM scoped WHERE sent_at>=? AND sent_at<?),
    ranked AS (SELECT *,row_number() OVER (PARTITION BY conversation_id ORDER BY sent_at DESC,id DESC) rn
      FROM period WHERE direction<>'system'),
    latest AS (SELECT *,row_number() OVER (PARTITION BY conversation_id ORDER BY sent_at DESC,id DESC) rn
      FROM scoped WHERE direction<>'system'),
    statuses AS (
      SELECT p.conversation_id,p.title,p.id last_message_id,p.sent_at last_message_at,p.direction last_direction,
        l.sent_at latest_message_at,l.direction latest_direction,
        (SELECT count(*) FROM period x WHERE x.conversation_id=p.conversation_id) message_count,
        EXISTS(SELECT 1 FROM scoped x WHERE x.conversation_id=p.conversation_id AND x.direction='outgoing'
          AND x.sent_at>p.sent_at) replied_later,
        EXISTS(SELECT 1 FROM scoped x WHERE x.conversation_id=p.conversation_id AND x.sent_at=p.sent_at
          AND x.direction IN ('incoming','outgoing') AND x.direction<>p.direction) same_second_ambiguous
      FROM ranked p JOIN latest l ON l.conversation_id=p.conversation_id AND l.rn=1 WHERE p.rn=1
    )"""
    params.extend([start, end])
    candidate = "last_direction='incoming' AND NOT replied_later AND NOT same_second_ambiguous"
    totals = dict(conn.execute(scope + f""" SELECT
      (SELECT count(*) FROM period) messages,
      (SELECT count(DISTINCT conversation_id) FROM period) active_conversations,
      (SELECT count(*) FROM statuses) conversations_with_non_system_messages,
      (SELECT count(*) FROM statuses WHERE {candidate}) candidate_count,
      (SELECT max(sent_at) FROM scoped) latest_local_record_at""", params).fetchone())
    rows = conn.execute(scope + f" SELECT *,({candidate}) reply_candidate FROM statuses ORDER BY last_message_at DESC,conversation_id LIMIT ? OFFSET ?", [*params, limit + 1, offset]).fetchall()
    items = [{**dict(row), 'reply_candidate': bool(row['reply_candidate']), 'replied_later': bool(row['replied_later']), 'same_second_ambiguous': bool(row['same_second_ambiguous'])} for row in rows[:limit]]
    return {'start': start, 'end': end, 'coverage': totals, 'items': items,
            'has_more': len(rows) > limit, 'next_offset': offset + len(items),
            'notice': '仅覆盖当前账号本地已导入的私聊。按范围内最后一条非系统消息排序；候选=最后收到且本地未见此后发出。同秒方向冲突标为不确定，不算确定候选。最后收到不等于必须回复，后续发出也不证明已答复该事项；重要性须按需read_context回原文。无当日记录不能改用最新记录日期，也不能称无待办。'}
