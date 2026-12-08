import unittest

from local_assistant.student_card import parse_student_card


class StudentCardTest(unittest.TestCase):
    def test_common_formats(self):
        for card in ['李明 00123456', '00123456-李明', '李明00123456', '00123456李明', '姓名：李明 学号：00123456', '学号:00123456，姓名:李明']:
            with self.subTest(card=card):
                self.assertEqual(parse_student_card(card), ('李明', '00123456'))

    def test_alphanumeric_and_compound_surname(self):
        self.assertEqual(parse_student_card('欧阳明 / AB012345'), ('欧阳明', 'AB012345'))
        self.assertEqual(parse_student_card('张三_A012345'), ('张三', 'A012345'))

    def test_partial_and_unknown(self):
        for card, expected in [(None, ('', '')), ('', ('', '')), ('小可爱', ('', '')), ('李明', ('李明', '')), ('00123456', ('', '00123456')), ('李明 23', ('李明', '')), ('Alice', ('', '')), ('姓名：阿布 学号：00123456', ('阿布', '00123456'))]:
            with self.subTest(card=card):
                self.assertEqual(parse_student_card(card), expected)

    def test_ambiguous_fields_are_empty(self):
        self.assertEqual(parse_student_card('李明 张三 00123456'), ('', '00123456'))
        self.assertEqual(parse_student_card('李明 00123456 00987654'), ('李明', ''))
        self.assertEqual(parse_student_card('姓名：李明 姓名：张三 学号：00123456'), ('', '00123456'))

    def test_no_substring_or_nickname_inference(self):
        for card in ['我是李明呀', '快乐00123456同学', 'QQ:00123456', '昵称：李明', '软件工程']:
            with self.subTest(card=card):
                self.assertEqual(parse_student_card(card), ('', ''))

    def test_explicit_other_identifiers_are_excluded(self):
        for card in ['姓名：王明 QQ： 12345678', '姓名：王明 电话 13800000000', '王明 手机号：13800000000', '王明 qq: 12345678', '姓名：王明 账号 12345678', '王明 昵称： 12345678']:
            with self.subTest(card=card):
                self.assertEqual(parse_student_card(card), ('王明', ''))
        self.assertEqual(parse_student_card('王明 QQ：12345678 学号：00123456 电话 13800000000'), ('王明', '00123456'))

    def test_explicit_dotted_name(self):
        self.assertEqual(parse_student_card('姓名：阿布·阿明 学号：00123456'), ('阿布·阿明', '00123456'))
