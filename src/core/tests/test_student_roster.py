import tempfile
import unittest
from pathlib import Path

from local_assistant.errors import CoreError
from local_assistant.service import AssistantService
from local_assistant.student_roster import roster_target


class StudentRosterTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.app = AssistantService(Path(folder.name))
        self.agent = self.app.workspace_agent
        with self.app.storage.connect() as db:
            db.executemany("INSERT INTO conversations(id,account_id,kind,peer_qq,title,platform) VALUES(?,?,?,?,?,'qq')", [
                ('g', 'a', 'group', '900001', '合成班群'), ('g2', 'a', 'group', '900002', '合成二群'),
                ('foreign', 'b', 'group', '900001', '另一账号'), ('private', 'a', 'c2c', '900001', '私聊')])
            db.executemany('INSERT INTO qq_member_caches VALUES(?,?,?,?)', [
                ('a', '900001', 205, 'synthetic'), ('b', '900001', 1, 'synthetic')])
            db.executemany('INSERT INTO qq_group_members VALUES(?,?,?,?,?,?,?)', [
                ('a', '900001', str(i), '', '', '忽略昵称', f'王明 {i:08}' if i < 200 else '')
                for i in range(201)])
            db.execute("INSERT INTO qq_group_members VALUES('b','900001','1','','','','李红 99999000')")

    def test_three_pages_complete_scoped_persisted(self):
        task = self.agent.begin('a', '查找群900001所有人的学生姓名和学号（备注）')
        self.assertTrue(task['student_card_query'])
        result = self.agent.student_cards(task['run_id'], 'a')
        self.assertEqual(result['status'], 'completed')
        answer = result['answer']
        for i in range(200):
            self.assertEqual(answer.count(f'王明 · {i:08}'), 1)
        self.assertIn('共读取 201 人', answer)
        self.assertIn('群资料人数 205', answer)
        self.assertIn('空名片', answer)
        self.assertNotIn('忽略昵称', answer)
        self.assertNotIn('99999000', answer)
        item = self.agent.get_session(task['session_id'], 'a')['items'][0]
        self.assertEqual(item['answer'], answer)
        self.assertEqual((item['steps'][0]['member_count'], item['steps'][0]['batches']), (201, 3))
        self.assertEqual(item['source_messages'], 0)
        with self.assertRaises(CoreError):
            self.agent.student_cards(task['run_id'], 'a')

    def test_fixed_group_and_historical_fallback(self):
        with self.app.storage.connect() as db:
            for i, card in enumerate(['张明 000001', '张明 000002']):
                db.execute("""INSERT INTO messages(id,conversation_id,source_key,sent_at,direction,sender_key,
                    sender_qq,sender_name,sender_card,text,content_kind,parse_status,platform,account_id)
                    VALUES(?,'g2',?,?,'incoming','u','100001','其他显示名',?,'正文不应出现','文本','partial','qq','a')""",
                    (str(i), str(i), i, card))
        task = self.agent.begin('a', '列出本群成员的姓名和学号', conversation_id='g2')
        answer = self.agent.student_cards(task['run_id'], 'a')['answer']
        self.assertIn('历史发言者', answer)
        self.assertIn('共读取 1 人', answer)
        self.assertIn('张明 · 000002', answer)
        self.assertNotIn('000001', answer)
        self.assertNotIn('正文', answer)

    def test_scope_and_query_are_enforced_in_core(self):
        for group in ('g2', 'private'):
            task = self.agent.begin('a', '列出群900001所有人姓名和学号', conversation_id=group)
            with self.assertRaises(CoreError):
                self.agent.student_cards(task['run_id'], 'a')
        task = self.agent.begin('a', '列出群900001所有人姓名和学号')
        with self.assertRaises(CoreError):
            self.agent.student_cards(task['run_id'], 'b')
        ordinary = self.agent.begin('a', '帮我写一条通知')
        with self.assertRaises(CoreError):
            self.agent.student_cards(ordinary['run_id'], 'a')

    def test_narrow_requests_stay_in_general_chat(self):
        for question in ('只查王明的姓名和学号', '按群名片查学号是000001的学生姓名',
                         '不要列出本群所有人的姓名和学号', '写一首关于学号和姓名的诗'):
            self.assertIsNone(roster_target(question))
