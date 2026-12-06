import unittest
from unittest.mock import patch
import test_ai as fixtures
from local_assistant.errors import CoreError
from local_assistant.student_roster import roster_target,student_roster


class StudentRosterCrossGroupTest(unittest.TestCase):
    setUp=fixtures.AITest.setUp
    add_message=fixtures.AITest.add_message

    def seed(self):
        with self.app.storage.connect() as conn:
            for cid,qq,title in [('group-a','12345','软件同学群'),('group-b','23456','年级群'),('group-c','34567','其他账号群')]:
                conn.execute('UPDATE conversations SET peer_qq=?,title=? WHERE id=?',(qq,title,cid))
            conn.executemany('INSERT INTO qq_member_caches VALUES(?,?,?,?)',[
                ('a','12345',3,'synthetic'),('a','23456',4,'synthetic'),('b','34567',1,'synthetic')])
            conn.executemany('INSERT INTO qq_group_members VALUES(?,?,?,?,?,?,?)',[
                ('a','12345','1','u1','1','同名',''),('a','12345','2','u2','2','同名',''),('a','12345','3','','3','未匹配',''),
                ('a','23456','1','u1','1','同名','20240001 张甲'),('a','23456','2','u2','2','同名','20240002 张乙'),
                ('a','23456','9','u9','9','同名','20240009 王无关'),('a','23456','bad','u1','8','同名','20240008 王冲突'),
                ('b','34567','1','u1','1','同名','20249999 李外人')])

    def answer(self,question,fixed=''):
        target=roster_target(question)
        self.assertIsNotNone(target)
        with self.app.storage.connect() as conn:
            return student_roster(self.app,conn,'a',{'student_card_target':target,'allowed_kinds':['group'],'conversation_id':fixed})[0]

    def test_user_sentence_silent_members_same_name_and_cross_account(self):
        self.seed()
        answer=self.answer('帮我收集下软件同学群的所有成员的学号姓名（可以在另一个群的群备注查到）')
        self.assertIn('张甲',answer);self.assertIn('张乙',answer)
        self.assertIn('20240001',answer);self.assertIn('共读取 3 人',answer)
        self.assertIn('待核对 1 人',answer)
        for excluded in ('王无关','王冲突','李外人'):self.assertNotIn(excluded,answer)

    def test_no_cross_group_without_request_and_explicit_source(self):
        self.seed()
        local=self.answer('帮我收集下软件同学群的所有成员的学号姓名')
        self.assertNotIn('张甲',local)
        matched=self.answer('帮我收集下软件同学群的所有成员的学号姓名（可以在年级群的群备注查到）')
        self.assertIn('张甲',matched)
        with self.app.storage.connect() as conn:
            conn.execute("INSERT INTO conversations(id,kind,title,platform,account_id,peer_qq) VALUES('other','group','无关群','qq','a','45678')")
            conn.execute("INSERT INTO qq_group_members VALUES('a','45678','3','','3','未匹配','20240003 赵丙')")
        self.assertNotIn('赵丙',self.answer('帮我收集下软件同学群的所有成员的学号姓名（可以在年级群的群备注查到）'))

    def test_conflicting_cards_and_ambiguous_groups(self):
        self.seed()
        with self.app.storage.connect() as conn:
            conn.execute("INSERT INTO conversations(id,kind,title,platform,account_id,peer_qq) VALUES('other','group','另一群','qq','a','45678')")
            conn.execute("INSERT INTO qq_group_members VALUES('a','45678','1','u1','1','同名','20240088 王另一')")
        answer=self.answer('帮我收集下软件同学群的所有成员的学号姓名（可以在另一个群的群备注查到）')
        self.assertIn('冲突',answer)
        self.assertNotIn('1. 张甲 · 20240001',answer)
        with self.app.storage.connect() as conn:conn.execute("UPDATE conversations SET title='软件同学群' WHERE id='other'")
        with self.assertRaises(CoreError):self.answer('帮我收集下软件同学群的所有成员的学号姓名')

    def test_fixed_group_and_numeric_target(self):
        self.seed()
        self.assertIn('共读取 3 人',self.answer('所有成员学号姓名',fixed='group-a'))
        self.assertIn('共读取 3 人',self.answer('帮我收集下12345群的所有成员的学号姓名'))
        with self.assertRaises(CoreError):self.answer('帮我收集下软件同学群的所有成员的学号姓名（可以在另一个群的群备注查到）',fixed='group-a')

    def test_natural_request_uses_only_local_persisted_path(self):
        self.seed()
        with patch.object(self.app.chat_memory,'prompt_context',side_effect=AssertionError('no unrelated model context')):
            begun=self.app.workspace_agent.begin('a','帮我收集下软件同学群的所有成员的学号姓名（可以在另一个群的群备注查到）')
        self.assertTrue(begun['student_card_query'])
        self.assertNotIn('tools',begun)
        result=self.app.workspace_agent.student_cards(begun['run_id'],'a')
        self.assertEqual(result['status'],'completed')
        self.assertIn('张甲',result['answer'])
        saved=self.app.workspace_agent.get_session(begun['session_id'],'a')['items'][0]
        self.assertEqual(saved['answer'],result['answer'])
        self.assertEqual(saved['steps'][0]['member_count'],3)

    def test_missing_source_number_does_not_expand_to_all_groups(self):
        self.seed()
        with self.app.storage.connect() as conn:conn.execute("UPDATE conversations SET peer_qq='' WHERE id='group-b'")
        with self.assertRaises(CoreError):self.answer('帮我收集下软件同学群的所有成员的学号姓名（可以在年级群的群备注查到）')
