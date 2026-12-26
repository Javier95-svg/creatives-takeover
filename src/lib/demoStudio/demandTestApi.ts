import { supabase } from '@/integrations/supabase/client';
import type { DemoTest, TestAnswer, TestInvite } from './demandTest';

// The generated types do not include these tables yet, like the rest of Demo Studio.
const db = supabase as any;
const TEST = 'id,demo_id,audience,price,people,target,ends_at,locked_at,closed_at';
const INVITE = 'id,name,token,opened_at,finished_at,answer,reason';
export type TestTerms = Pick<DemoTest, 'audience' | 'price' | 'people' | 'target' | 'ends_at'>;

const unwrap = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message);
  return data;
};

/** The newest test of a demo with everyone invited to it. */
export async function loadDemoTest(demoId: string): Promise<{ test: DemoTest; invites: TestInvite[] } | null> {
  const test = unwrap<DemoTest | null>(await db.from('demo_tests').select(TEST).eq('demo_id', demoId).order('created_at', { ascending: false }).limit(1).maybeSingle());
  if (!test) return null;
  return { test, invites: unwrap<TestInvite[]>(await db.from('demo_test_invites').select(INVITE).eq('test_id', test.id).order('created_at').order('id')) ?? [] };
}
export const createDemoTest = async (demoId: string, terms: TestTerms) =>
  unwrap<DemoTest>(await db.from('demo_tests').insert({ demo_id: demoId, ...terms }).select(TEST).single());
export const updateDemoTest = async (id: string, terms: TestTerms) =>
  unwrap<DemoTest>(await db.from('demo_tests').update(terms).eq('id', id).select(TEST).single());
export const closeDemoTest = async (id: string) =>
  unwrap<DemoTest>(await db.from('demo_tests').update({ closed_at: new Date().toISOString() }).eq('id', id).select(TEST).single());
export const addInvites = async (testId: string, names: string[]) =>
  unwrap<TestInvite[]>(await db.from('demo_test_invites').insert(names.map((name) => ({ test_id: testId, name }))).select(INVITE));
/** Someone who has not opened it is removed. Someone who has only loses their name, so results stay honest. */
export async function forgetInvite(invite: TestInvite): Promise<TestInvite | null> {
  if (!invite.opened_at) {
    const gone = unwrap<Array<{ id: string }>>(await db.from('demo_test_invites').delete().eq('id', invite.id).select('id'));
    if (gone.length) return null; // Empty when they opened it a moment ago: erase the name instead.
  }
  return unwrap<TestInvite>(await db.from('demo_test_invites').update({ name: '' }).eq('id', invite.id).select(INVITE).single());
}

export interface InviteView { name: string; sender: string; price: string; answer: TestAnswer | null; reason: string | null; ended: boolean; ownerView: boolean }
/** What an invited person's page does: say it was opened or finished, or send their answer. */
export async function visitInvite(demoId: string, invite: string, step: 'open' | 'finish' | TestAnswer, reason?: string): Promise<InviteView> {
  const { data, error } = await supabase.functions.invoke('demo-studio-event', { body: { demoId, invite, step, reason } });
  if (error) throw error;
  if (!data?.view) throw new Error(data?.error || 'That did not go through.');
  return data.view as InviteView;
}
