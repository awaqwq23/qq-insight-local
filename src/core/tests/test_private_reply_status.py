import json
import unittest
import test_ai as fixtures
from local_assistant.errors import CoreError


class PrivateReplyStatusTest(unittest.TestCase):
    setUp = fixtures.AITest.setUp
    add_message = fixtures.AITest.add_message

    def seed(self):
        with self.app.storage.connect() as conn:
            for cid, account in [('pending', 'a'), ('replied', 'a'), ('sent', 'a'), ('tie', 'a'), ('other', 'b')]:
                conn.execute("INSERT INTO conversations(id,kind,title,account_id) VALUES(?,'c2c',?,?)", (cid, cid, account))
            for mid, cid, at, direction in [('a', 'pending', 101, 'incoming'), ('b', 'replied', 102, 'incoming'), ('c', 'sent', 103, 'outgoing'), ('d', 'replied', 250, 'outgoing'), ('e', 'other', 104, 'incoming'), ('f', 'tie', 105, 'incoming'), ('g', 'tie', 105, 'outgoing'), ('h', 'private', 106, 'system')]:
                self.add_message(conn, mid, cid, '合成正文不得批量传给模型', at)
                conn.execute('UPDATE messages SET direction=? WHERE id=?', (direction, mid))

    def query(self, **args):
        run = self.app.workspace_agent.begin('a', '100到200秒的私聊有哪些没回复')['run_id']
        return self.app.workspace_agent.tool(run, 'a', 'private_reply_status', {'start': 100, 'end': 200, **args})

    def test_exact_counts_pagination_replied_later_and_no_body(self):
        self.seed()
        result = self.query(limit=2)
        self.assertEqual(result['coverage'], {'messages': 6, 'active_conversations': 5, 'conversations_with_non_system_messages': 4, 'candidate_count': 1, 'latest_local_record_at': 250})
        self.assertEqual([x['conversation_id'] for x in result['items']], ['tie', 'sent'])
        self.assertTrue(result['items'][0]['same_second_ambiguous'])
        self.assertFalse(result['items'][0]['reply_candidate'])
        self.assertTrue(result['has_more'])
        second = self.query(limit=2, offset=result['next_offset'])
        self.assertEqual([x['conversation_id'] for x in second['items']], ['replied', 'pending'])
        self.assertTrue(second['items'][0]['replied_later'])
        self.assertFalse(second['items'][0]['reply_candidate'])
        self.assertTrue(second['items'][1]['reply_candidate'])
        self.assertFalse(second['has_more'])
        self.assertNotIn('合成正文', json.dumps(result, ensure_ascii=False))

    def test_empty_day_keeps_requested_range_and_reports_latest_record(self):
        self.seed()
        result = self.query(start=300, end=400)
        self.assertEqual(result['items'], [])
        self.assertEqual(result['coverage']['messages'], 0)
        self.assertEqual(result['coverage']['latest_local_record_at'], 250)
        self.assertEqual((result['start'], result['end']), (300, 400))
        with self.app.storage.connect() as conn:conn.execute('DELETE FROM messages')
        self.assertIsNone(self.query()['coverage']['latest_local_record_at'])

    def test_authorization_fixed_conversation_and_validation(self):
        self.seed()
        run = self.app.workspace_agent.begin('a', '群聊有哪些未回复')['run_id']
        with self.assertRaises(CoreError) as error:
            self.app.workspace_agent.tool(run, 'a', 'private_reply_status', {'start': 100, 'end': 200})
        self.assertEqual(error.exception.code, 'SCOPE_NOT_ALLOWED')
        fixed = self.app.workspace_agent.begin('a', '哪些未回复', conversation_id='private')['run_id']
        result = self.app.workspace_agent.tool(fixed, 'a', 'private_reply_status', {'start': 100, 'end': 200})
        self.assertEqual(result['coverage']['active_conversations'], 1)
        self.assertEqual(result['items'], [])
        for args in [{'start': None}, {'end': 100}, {'limit': True}, {'offset': -1}]:
            with self.assertRaises(CoreError):self.query(**args)

    def test_self_identity_overrides_incoming_unknown_does_not_become_candidate(self):
        self.seed()
        with self.app.storage.connect() as conn:
            conn.execute("UPDATE messages SET sender_qq='a' WHERE id='a'")
            conn.execute("UPDATE messages SET direction='unknown' WHERE id='b'")
        result = self.query()
        by_id = {x['conversation_id']: x for x in result['items']}
        self.assertEqual(by_id['pending']['last_direction'], 'outgoing')
        self.assertEqual(by_id['replied']['last_direction'], 'unknown')
        self.assertEqual(result['coverage']['candidate_count'], 0)


if __name__ == '__main__':unittest.main()
