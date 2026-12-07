import json,sqlite3,unittest
import test_ai as fixtures
from local_assistant.errors import CoreError


class WorkspaceChatsTest(unittest.TestCase):
    setUp=fixtures.AITest.setUp
    add_message=fixtures.AITest.add_message

    def test_relationship_day_uses_only_the_preceding_branch_scope(self):
        agent=self.app.workspace_agent
        first=agent.begin('a','查看2026-11-12我和「private」的私聊，分析可能的感受。')
        agent.finish(first['run_id'],'a',{'answer':'合成回复'})
        # A conversation saved by 0.18.16 only has the relationship_scope field.
        with self.app.storage.connect() as conn:
            row=conn.execute('SELECT context_json FROM workspace_runs WHERE id=?',(first['run_id'],)).fetchone()
            context=json.loads(row[0]);scope=context.pop('lookup')
            context['relationship_scope']={'conversation_id':scope['id'],'day':scope['day']}
            conn.execute('UPDATE workspace_runs SET context_json=? WHERE id=?',(json.dumps(context),first['run_id']))
        follow=agent.begin('a','他那天对我是什么感情',session_id=first['session_id'])
        self.assertEqual(follow['focused_read'],first['focused_read'])
        self.assertTrue(follow['focused_read']['relationship_day'])
        agent.finish(follow['run_id'],'a',{'answer':'合成回复'})
        edited=agent.begin('a','他那天对我是什么感情',session_id=first['session_id'],edit_run_id=first['run_id'])
        self.assertTrue(edited['needs_relationship_day'])
        self.assertIsNone(edited['focused_read'])
        self.assertEqual(edited['allowed_kinds'],['group'])

    def test_lookup_filters_large_day_in_sql_and_limits_references(self):
        agent=self.app.workspace_agent
        with self.app.storage.connect() as conn:
            for i in range(3000):
                self.add_message(conn,f'bulk-{i}','group-b','考试安排，准备材料' if i==2410 else '课间闲聊',104400+i)
            conn.execute("INSERT INTO conversations(id,kind,title,platform,account_id) VALUES('short','group','group','qq','a')")
        longer=agent.begin('a','查一下群聊group-b在1970-01-02的聊天消息，一共有多少条？')
        self.assertEqual(longer['lookup']['id'],'group-b')
        agent.finish(longer['run_id'],'a',{'answer':'合成条数'})
        begin=agent.begin('a','查「group-b」1970-01-02所有含“考试安排”的消息原文和时间。')
        self.assertEqual(begin['lookup']['literal'],'考试安排')
        page=agent.tool(begin['run_id'],'a','search_messages',{'queries':['考试安排'],'prefer_cache':False})
        self.assertEqual(page['selected_messages'],1)
        self.assertFalse(page['has_more'])
        with self.assertRaises(CoreError):agent.tool(begin['run_id'],'a','search_messages',{'conversation_ids':['group-a']})
        agent.finish(begin['run_id'],'a',{'answer':'已核对考试安排。'})
        literal=agent.begin('a','同群同日，有没有提过“group-a”？请给准确条数。',session_id=begin['session_id'])
        self.assertEqual((literal['lookup']['id'],literal['lookup']['literal']),('group-b','group-a'))
        agent.finish(literal['run_id'],'a',{'answer':'合成统计'})
        archive=self.root/'scoped.db';self.app.export_archive(str(archive))
        restored=fixtures.AssistantService(self.root/'scoped-restored');restored.manual_import(str(archive),'app_db')
        next_turn=restored.workspace_agent.begin('a','还是这个群这一天，最后一条消息是几点几分？',session_id=begin['session_id'])
        self.assertEqual(next_turn['lookup']['id'],'group-b')
        self.assertEqual(next_turn['lookup']['day'],begin['lookup']['day'])

    def test_group_discussion_preserves_scope_and_separates_names_from_tasks(self):
        agent=self.app.workspace_agent
        with self.app.storage.connect() as conn:
            conn.execute("UPDATE conversations SET title='周末作业小组' WHERE id='group-b'")
            self.add_message(conn,'group-story','group-b','周末去打球',104400)
        first=agent.begin('a','只看「周末作业小组」1970-01-02。概括群里聊了什么，提一下值得记住的事，学习和闲聊都考虑进去。')
        self.assertEqual(first['lookup']['mode'],'discussion')
        agent.tool(first['run_id'],'a','read_context',{})
        agent.finish(first['run_id'],'a',{'answer':'合成总结'})
        with self.app.storage.connect() as conn:
            conn.execute("UPDATE workspace_runs SET question=?,context_json=json_remove(context_json,'$.lookup') WHERE id=?",('只看「周末作业小组」1970-01-02，说明大家的安排。',first['run_id']))
        for q in ('还是这个群这一天，评价当天的相处氛围，给一两句原话。','还是这个群这一天，我对游戏和音乐感兴趣，推荐值得回看的讨论。'):
            turn=agent.begin('a',q,session_id=first['session_id'])
            self.assertEqual((turn['lookup']['id'],turn['lookup']['day'],turn['lookup']['mode']),('group-b',first['lookup']['day'],'discussion'))
            agent.finish(turn['run_id'],'a',{'answer':'合成分析'})
        unclear=agent.begin('a','这个群这一天，给我几条原文。',session_id=first['session_id'])
        self.assertTrue(unclear['needs_relationship_day'])
        agent.finish(unclear['run_id'],'a',{'answer':'待补充'})
        replacement=agent.begin('a','还是这个群这一天。总结全天主要话题，哪些值得回看，最好带时间。',session_id=first['session_id'])
        self.assertEqual((replacement['lookup']['id'],replacement['lookup']['mode'],replacement['lookup']['literal']),('group-b','discussion',''))

    def test_interest_subject_and_neighboring_records_stay_within_group_day(self):
        agent=self.app.workspace_agent
        with self.app.storage.connect() as conn:
            for i in range(571):
                text='欢迎大家交流' if i==1 else '星图方案'+str(i) if i in range(100,550,50) else '合成邻条'+str(i)
                self.add_message(conn,'interest-'+str(i),'group-b',text,104400+i)
            self.add_message(conn,'other-interest','group-a','另一群的星图',104500)
        turn=agent.begin('a','看「group-b」1970-01-02。我对星图相关的玩法和交流感兴趣，推荐值得回看的讨论，带原话。')
        terms=turn['lookup']['interests']
        self.assertEqual(terms,['星图'])
        tool=lambda name,**args:agent.tool(turn['run_id'],'a',name,args)
        self.assertEqual(tool('statistics')['totals']['messages'],571)
        self.assertEqual(tool('statistics',queries=terms)['totals']['messages'],9)
        page=tool('read_context',queries=terms,neighbors=2,prefer_cache=False,limit=100)
        texts=[r[4] for r in page['messages']]
        self.assertEqual(len(texts),45)
        self.assertEqual(sum('星图' in t for t in texts),9)
        self.assertIn('合成邻条99',texts)
        self.assertNotIn('另一群的星图',texts)

    def test_citation_opens_only_verified_source_on_current_branch(self):
        agent=self.app.workspace_agent
        with self.app.storage.connect() as conn:
            self.add_message(conn,'clickable','group-b','合成原话🌱',104400)
            self.add_message(conn,'clickable-second','group-b','另一段原话',104401)
        turn=agent.begin('a','查看「group-b」1970-01-02的群聊，概括当天的讨论。')
        page=agent.tool(turn['run_id'],'a','read_context')
        refs=[];sections=[]
        for ref,d,time,_,text,_ in page['messages']:
            refs.append(ref)
            sections.append('讨论理由\n\n'+page['days'][d]+' '+time+' · 合成人\n'+text)
        self.assertEqual(len(refs),2)
        agent.finish(turn['run_id'],'a',{'answer':'\n\n'.join(sections),'evidence_ids':refs})
        args={'session_id':turn['session_id'],'run_id':turn['run_id'],'reference':refs[0],'account_id':'a'}
        item=agent.get_session(turn['session_id'],'a')['items'][0]
        targets={c['quote'].split('\n')[-1]:agent.citation_context(**{**args,'reference':c['reference']})['target_id'] for c in item['citations']}
        self.assertEqual(targets,{'合成原话🌱':'clickable','另一段原话':'clickable-second'})
        with self.assertRaises(CoreError):agent.citation_context(**{**args,'account_id':'b'})
        with self.assertRaises(CoreError):agent.citation_context(**{**args,'reference':'r9999'})
        edited=agent.begin('a','新分支',session_id=turn['session_id'],edit_run_id=turn['run_id'])
        agent.finish(edited['run_id'],'a',{'answer':'没有引文'})
        self.assertEqual(agent.get_session(turn['session_id'],'a')['items'][0]['citations'],[])
        with self.assertRaises(CoreError):agent.citation_context(**args)
        agent.select_branch(turn['session_id'],'a',turn['run_id'])
        with self.app.storage.connect() as conn:conn.execute("UPDATE messages SET text='来源已变化' WHERE id='clickable'")
        remaining=agent.get_session(turn['session_id'],'a')['items'][0]['citations']
        self.assertEqual([c['reference'] for c in remaining],[refs[1]])
        with self.assertRaises(CoreError):agent.citation_context(**args)

    def test_scoped_recommendation_followups_keep_segment_and_branch(self):
        a=self.app.workspace_agent
        with self.app.storage.connect() as conn:
            for i,text in enumerate(['观星图','去球场吗','我可以打球']):
                self.add_message(conn,'seg-'+str(i),'group-b',text,104400+i)
        first=a.begin('a','推荐「group-b」1970-01-02的两段有趣讨论。')
        wire=a.tool(first['run_id'],'a','read_context');refs=[r[0] for r in wire['messages']]
        picks=[{'reason':'看星图。','brief':'看星图。','reference':refs[0]},{'reason':'球友约球。','brief':'球友约球。','reference':refs[2]}]
        a.finish(first['run_id'],'a',{'answer':'两个看点','recommendations':picks,'evidence_ids':[refs[0],refs[2]]})
        begin=lambda q,**kw:a.begin('a',q,session_id=first['session_id'],**kw)
        short=begin('太长了，把刚才推荐的两段各用一句话说清楚。')
        self.assertEqual(short['pick_followup']['answer'],'1. 看星图。\n2. 球友约球。')
        a.finish(short['run_id'],'a',short['pick_followup'])
        detail=begin('第二段是谁先提的？给原话和时间。')
        source=detail['pick_followup'];self.assertEqual(source['reason'],'球友约球。')
        self.assertEqual([r[-1] for r in source['records']][-2:],['去球场吗','我可以打球'])
        self.assertNotEqual(source['records'][-2][0],source['representative'])
        a.finish(detail['run_id'],'a',{'answer':'已核对。'})
        switch=begin('查询范围：群聊「group-a」；日期：1970-01-03。\n沿用上一个问题。')
        self.assertEqual((switch['lookup']['id'],switch['lookup']['day']['date']),('group-a','1970-01-03'))
        a.finish(switch['run_id'],'a',{'answer':'新范围无推荐。'})
        self.assertIn('clarification',begin('第二段是谁先提的？'))
        other=a.begin('a','第二段是谁先提的？')
        self.assertIn('clarification',other)

    def test_scope_form_replaces_member_when_question_uses_pronoun(self):
        a=self.app.workspace_agent
        with self.app.storage.connect() as conn:
            self.add_message(conn,'m-a','group-b','A自己的合成原话',104400)
            self.add_message(conn,'m-b','group-b','B自己的合成原话',104402)
            conn.execute("UPDATE messages SET sender_qq='200002',sender_key='userB',sender_name='LocalUser2' WHERE id='m-b'")
        first=a.begin('a','看「group-b」1970-01-02。分析合成人的表达习惯，附自己的原话。')
        a.tool(first['run_id'],'a','read_context');a.finish(first['run_id'],'a',{'answer':'A的表达习惯。'})
        next_turn=a.begin('a','查询范围：群聊「group-b」；日期：1970-01-02；成员：LocalUser2。\n概括他的表达习惯，附两句他自己的原话。',session_id=first['session_id'])
        self.assertEqual((next_turn['lookup']['mode'],next_turn['lookup']['sender']),('discussion','200002'))
        wire=a.tool(next_turn['run_id'],'a','read_context')
        self.assertEqual([r[4] for r in wire['messages']],['B自己的合成原话'])
        a.finish(next_turn['run_id'],'a',{'answer':'B的表达习惯。'})
        scope=a.get_session(first['session_id'],'a')['items'][-1]['query_scope']
        self.assertEqual((scope['sender'],scope['sender_label'],scope['date']),('200002','LocalUser2','1970-01-02'))
        with self.app.storage.connect() as conn:
            conn.execute("UPDATE conversations SET peer_qq='880001' WHERE id='group-b'")
            conn.executemany('INSERT INTO qq_group_members VALUES(?,?,?,?,?,?,?)',[
                ('a','880001','userB','userB','200002','成员昵称','本群名片'),
                ('a','880002','userB','userB','200002','其他昵称','别群名片')])
        scope=a.get_session(first['session_id'],'a')['items'][-1]['query_scope']
        self.assertEqual((scope['sender'],scope['sender_label']),('200002','本群名片'))
        card=a.begin('a','查询范围：群聊「group-b」；日期：1970-01-02；成员：本群名片。\n概括他的表达习惯。',session_id=first['session_id'])
        self.assertEqual(card['lookup']['sender'],'200002')
        self.assertEqual([r[4] for r in a.tool(card['run_id'],'a','read_context')['messages']],['B自己的合成原话'])

    def test_semantic_tasks_and_interest_aliases_keep_literal_search_exact(self):
        a=self.app.workspace_agent
        for text,mode,term in [
            ('有没有人在找球搭子？那天约起来了没有，缺不缺人？给原话和时间。','discussion','缺人'),
            ('我喜欢给原版游戏加新内容、改变玩法。推荐两段。','discussion','数据包'),
            ('想省点钱收前人用过的上课用书。是否有人出售？给一条原话和时间。','discussion',None),
            ('有没有人卖戴在耳朵上听歌的？要一条在卖的原话。','discussion',None),
            ('这里所有要交的东西都帮我理一下，后来改过的和原定时间分清。','course',None),
            ('整理所有要完成或上交的任务，确认哪些取消或补交。','course',None),
            ('列出所有含“模组”二字的消息原文和时间。','quotes',None)]:
            run=a.begin('a','看「group-b」1970-01-02 至 1970-01-08。'+text)
            lookup=run['lookup'];self.assertEqual(lookup['mode'],mode,text)
            self.assertEqual(lookup['day']['end']-lookup['day']['start'],7*86400)
            if term:self.assertIn(term,lookup['interests'])
            if mode=='quotes':self.assertEqual(lookup['literal'],'模组')
            a.finish(run['run_id'],'a',{'answer':'测试完成。'})

    def test_group_member_scope_is_applied_by_the_core(self):
        agent=self.app.workspace_agent
        with self.app.storage.connect() as conn:
            self.add_message(conn,'one-speaker','group-b','一起打球',104400)
            self.add_message(conn,'another-speaker','group-b','其他合成消息',104401)
            conn.execute("UPDATE messages SET sender_key='else',sender_qq='200002',sender_name='另一人' WHERE id='another-speaker'")
        turn=agent.begin('a','分析「group-b」1970-01-02群成员「合成人」的性格。给一句原话。')
        lookup=turn['lookup'];self.assertEqual((lookup['mode'],lookup['sender']),('discussion','100001'))
        self.assertEqual(agent.tool(turn['run_id'],'a','statistics')['totals']['messages'],1)
        with self.assertRaises(CoreError):agent.tool(turn['run_id'],'a','read_context',{'sender':'200002'})
        page=agent.tool(turn['run_id'],'a','read_context')
        self.assertEqual([r[4] for r in page['messages']],['一起打球'])
        agent.finish(turn['run_id'],'a',{'answer':'合成观察','evidence_ids':[page['messages'][0][0]]})

    def test_recent_chats_combines_scopes_archives_and_latest_turn(self):
        agent=self.app.workspace_agent
        for cid in ('','group-a','private'):
            session=agent.create_session('a',conversation_id=cid)
            value=agent.begin('a','合成问题'+cid,session_id=session['id'],conversation_id=cid)
            agent.finish(value['run_id'],'a',{'answer':'不应出现在列表的完整回答','evidence_ids':[]})
            if cid=='group-a':
                last=agent.begin('a','合成最新追问',session_id=session['id'],conversation_id=cid)
                agent.finish(last['run_id'],'a',error='合成失败')
                with self.app.storage.connect() as conn:conn.execute("UPDATE workspace_sessions SET updated_at='2099-01-01T00:00:00Z' WHERE id=?",(session['id'],))
        agent.create_session('a',title='尚未发送的空对话')
        foreign=agent.create_session('b',conversation_id='group-c')
        run=agent.begin('b','不能泄露',session_id=foreign['id'],conversation_id='group-c');agent.finish(run['run_id'],'b',error='合成失败')
        old=self.ai.prepare('group-a','a','summary',fixtures.MODEL,{'goal':'旧版用户分析'})
        self.ai.prepare('group-a','a','profile',fixtures.MODEL,{'goal':'工作区阶段画像:internal'})
        hidden=self.ai.prepare('group-a','a','work',fixtures.MODEL,{'goal':'内部压缩'})
        with self.app.storage.connect() as conn:conn.execute("UPDATE ai_jobs SET feature='context' WHERE id=?",(hidden['job_id'],))
        items=agent.recent_chats('a')['items']
        self.assertEqual(len(items),4)
        self.assertEqual(items[0]['preview'],'合成最新追问');self.assertEqual(items[0]['status'],'failed')
        self.assertEqual({v['conversation_kind'] for v in items},{'global','group','c2c'})
        self.assertEqual([v['id'] for v in items if v['kind']=='analysis'],[old['job_id']])
        self.assertTrue(all('answer' not in v and len(v['preview'])<=180 for v in items))
        self.assertNotIn('不能泄露',json.dumps(items,ensure_ascii=False))

    def test_recent_chats_paginates_ties_and_rejects_invalid_parameters(self):
        for i in range(3):self.turn('合成历史'+str(i))
        with self.app.storage.connect() as conn:conn.execute("UPDATE workspace_sessions SET updated_at='2026-10-27T00:00:00Z'")
        agent=self.app.workspace_agent;whole=agent.recent_chats('a')['items'];parts=[]
        for offset in range(3):
            page=agent.recent_chats('a',offset=offset,limit=1);parts.extend(page['items']);self.assertEqual(page['has_more'],offset<2)
        self.assertEqual([x['id'] for x in whole],[x['id'] for x in parts])
        self.assertEqual(agent.recent_chats('missing')['items'],[])
        for args in [{'account_id':''},{'account_id':[]},{'account_id':'a','limit':True},{'account_id':'a','limit':101},{'account_id':'a','offset':-1}]:
            with self.assertRaises(CoreError):agent.recent_chats(**args)

    def test_recent_chats_hides_deleted_records(self):
        value=self.app.workspace_agent.begin('a','合成失败问题');self.app.workspace_agent.finish(value['run_id'],'a',error='合成失败')
        old=self.ai.prepare('group-a','a','summary',fixtures.MODEL,{})
        with self.app.storage.connect() as conn:conn.execute("UPDATE ai_jobs SET status='failed' WHERE id=?",(old['job_id'],))
        self.ai.delete_history('group-a','a',old['job_id'])
        self.app.workspace_agent.delete_history(value['run_id'],'a')
        self.assertEqual(self.app.workspace_agent.recent_chats('a')['items'],[])

    def turn(self,question,session='',answer='',edit=''):
        value=self.app.workspace_agent.begin('a',question,session_id=session,edit_run_id=edit)
        self.app.workspace_agent.finish(value['run_id'],'a',{'answer':answer or question+'的回答','evidence_ids':[]})
        return value

    def test_same_chat_keeps_normal_followups_and_separate_chats_do_not_mix(self):
        first=self.turn('总结工作群','',answer='本对话唯一暗号：青柠')
        second=self.turn('请把重点改成三点',first['session_id'])
        self.assertEqual(second['previous_turns'][0]['answer'],'本对话唯一暗号：青柠')
        third=self.turn('再加一段背景',first['session_id']);self.assertEqual(len(third['previous_turns']),2)
        other=self.turn('不相关的新讨论');self.assertEqual(other['previous_turns'],[])
        self.assertNotEqual(other['session_id'],first['session_id'])
        with self.assertRaises(CoreError):self.app.workspace_agent.get_session(first['session_id'],'b')
        with self.assertRaises(CoreError):self.app.workspace_agent.rename_session(first['session_id'],'b','越界')
        with self.assertRaises(CoreError):self.app.workspace_agent.begin('b','越界',session_id=first['session_id'])

    def test_edit_and_regenerate_keep_old_branch_and_billing(self):
        first=self.turn('问题一');second=self.turn('问题二',first['session_id']);third=self.turn('问题三',first['session_id'])
        changed=self.turn('修改后的问题二',first['session_id'],edit=second['run_id'])
        self.assertEqual([p['question'] for p in changed['previous_turns']],['问题一'])
        current=self.app.workspace_agent.get_session(first['session_id'],'a')
        self.assertEqual([p['question'] for p in current['items']],['问题一','修改后的问题二'])
        self.assertEqual({p['id'] for p in current['branches']},{third['run_id'],changed['run_id']})
        self.app.workspace_agent.select_branch(first['session_id'],'a',third['run_id'])
        self.assertEqual(len(self.app.workspace_agent.get_session(first['session_id'],'a')['items']),3)
        regenerated=self.app.workspace_agent.begin('a','问题三',session_id=first['session_id'],edit_run_id=third['run_id'])
        attempt=self.ai.ledger.reserve_call(fixtures.MODEL,'agent',1000,512,job_id=regenerated['run_id'])
        self.ai.ledger.settle_call(attempt['attempt'],{'input_tokens':40,'output_tokens':10})
        self.app.workspace_agent.finish(regenerated['run_id'],'a',{'answer':'重试后的新回答','evidence_ids':[]})
        self.assertEqual([p['question'] for p in regenerated['previous_turns']],['问题一','问题二'])
        self.assertEqual(self.ai.ledger.list(account_id='a')['items'][0]['charged'],50)
        foreign=self.turn('其他对话')
        with self.assertRaises(CoreError):self.app.workspace_agent.select_branch(first['session_id'],'a',foreign['run_id'])
        with self.assertRaises(CoreError):self.app.workspace_agent.begin('a','跨分支修改',session_id=first['session_id'],edit_run_id=changed['run_id'])

    def test_private_context_inherits_within_chat_but_group_scope_filters_it(self):
        first=self.turn('比较群聊和我私聊',answer='私聊独有内容')
        inherited=self.turn('换一种表达',first['session_id'])
        self.assertEqual(inherited['allowed_kinds'],['group','c2c']);self.assertEqual(len(inherited['previous_turns']),1)
        group=self.turn('只看群聊里的工作',first['session_id'])
        self.assertEqual(group['allowed_kinds'],['group']);self.assertEqual(group['previous_turns'],[])
        self.assertEqual(group['context_notice']['scope_filtered'],2)
        read=self.app.workspace_agent.begin('a','再整理一遍',session_id=first['session_id'])
        result=self.app.workspace_agent.tool(read['run_id'],'a','chat_history',{})
        self.assertEqual([p['question'] for p in result['items']],['只看群聊里的工作'])

    def test_full_history_persists_and_can_be_read_when_request_context_is_bounded(self):
        text='合成旧回答需要完整保存。'*3000
        first=self.turn('很长的原问题'*600,answer=text)
        next_turn=self.app.workspace_agent.begin('a','简化这段回答',session_id=first['session_id'],context_bytes=2000)
        self.assertTrue(next_turn['previous_turns'][0]['truncated'])
        self.assertLessEqual(len(json.dumps(next_turn['previous_turns'][0],ensure_ascii=False,separators=(',',':')).encode()),2000)
        rebuilt='';offset=0
        while True:
            page=self.app.workspace_agent.tool(next_turn['run_id'],'a','chat_history',{'turn_id':first['run_id'],'offset':offset})
            rebuilt+=page['answer']
            if not page['has_more']:break
            offset=page['next_offset']
        self.assertEqual(rebuilt,text)
        other=self.turn('其他对话不可读取')
        with self.assertRaises(CoreError):self.app.workspace_agent.tool(next_turn['run_id'],'a','chat_history',{'turn_id':other['run_id']})
        restarted=fixtures.AssistantService(self.app.data_dir)
        detail=restarted.workspace_agent.get_session(first['session_id'],'a')
        self.assertEqual(detail['items'][0]['answer'],text);self.assertEqual(detail['items'][-1]['status'],'interrupted')

    def test_pagination_rename_and_busy_guard(self):
        first=self.turn('第一轮')
        for i in range(6):self.turn(f'追问{i}',first['session_id'])
        detail=self.app.workspace_agent.get_session(first['session_id'],'a',limit=3)
        self.assertTrue(detail['has_more']);self.assertEqual(detail['total_turns'],7)
        earlier=self.app.workspace_agent.get_session(first['session_id'],'a',offset=3,limit=3)
        self.assertNotEqual(earlier['items'][-1]['id'],detail['items'][0]['id'])
        self.app.workspace_agent.rename_session(first['session_id'],'a','课程研究')
        self.assertEqual(self.app.workspace_agent.get_session(first['session_id'],'a')['session']['title'],'课程研究')
        running=self.app.workspace_agent.begin('a','处理中',session_id=first['session_id'])
        with self.assertRaises(CoreError):self.app.workspace_agent.begin('a','不能并发',session_id=first['session_id'])
        with self.assertRaises(CoreError):self.app.workspace_agent.select_branch(first['session_id'],'a',first['run_id'])
        self.app.workspace_agent.finish(running['run_id'],'a',error='合成失败')
        self.app.workspace_agent.delete_history(running['run_id'],'a')
        self.assertEqual(self.app.workspace_agent.get_session(first['session_id'],'a')['total_turns'],7)

    def test_legacy_runs_migrate_individually_and_backup_keeps_branches(self):
        first=self.turn('旧任务一');second=self.turn('旧任务二')
        with self.app.storage.connect() as conn:
            conn.execute('DELETE FROM workspace_turns');conn.execute('DELETE FROM workspace_sessions')
        restarted=fixtures.AssistantService(self.app.data_dir)
        sessions=restarted.workspace_agent.list_sessions('a')['items'];self.assertEqual(len(sessions),2)
        session=next(s for s in sessions if s['head_id']==first['run_id'])
        one=restarted.workspace_agent.begin('a','旧任务续问',session_id=session['id'])
        restarted.workspace_agent.finish(one['run_id'],'a',{'answer':'续问结果','evidence_ids':[]})
        changed=restarted.workspace_agent.begin('a','旧问题修订',session_id=session['id'],edit_run_id=first['run_id'])
        restarted.workspace_agent.finish(changed['run_id'],'a',{'answer':'修订结果','evidence_ids':[]})
        archive=self.root/'session-backup.db';restarted.export_archive(str(archive))
        restored=fixtures.AssistantService(self.root/'session-restored');restored.manual_import(str(archive),'app_db')
        saved=restored.workspace_agent.get_session(session['id'],'a');self.assertEqual(len(saved['branches']),2)
        self.assertEqual(saved['items'][0]['question'],'旧问题修订')
        self.assertEqual(len(restored.workspace_agent.list_sessions('a')['items']),2)

    def test_import_rejects_cycles_and_legacy_backup_needs_no_new_tables(self):
        first=self.turn('备份问题');second=self.turn('备份续问',first['session_id'])
        archive=self.root/'bad-branch.db';self.app.export_archive(str(archive))
        with sqlite3.connect(archive) as conn:conn.execute('UPDATE workspace_turns SET parent_id=? WHERE run_id=?',(second['run_id'],first['run_id']))
        conn.close()
        restored=fixtures.AssistantService(self.root/'rejected')
        with self.assertRaises(CoreError):restored.manual_import(str(archive),'app_db')
        self.assertEqual(restored.workspace_agent.list_sessions('a')['items'],[])
        old=self.root/'old-backup.db';self.app.export_archive(str(old))
        with sqlite3.connect(old) as conn:conn.execute('DROP TABLE workspace_turns');conn.execute('DROP TABLE workspace_sessions')
        conn.close()
        restored.manual_import(str(old),'app_db')
        self.assertEqual(len(restored.workspace_agent.list_sessions('a')['items']),2)
