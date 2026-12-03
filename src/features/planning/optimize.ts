/*
=============================
optimize
--> Meminta optimizer CP-SAT di backend lalu memvalidasi menu yang diterima.
=============================
*/

import { api } from '@/shared/api';
import { isPlan, isPlanForm, isPrefs, isStock } from '@/shared/storage/validators';
import { isRecord } from '@/shared/typeguards';
import type { GenerationResult, OptimizeReply, Plan, PlanForm, Preferences, Stock } from './types';

const isMenu = (v: unknown): v is string[][] =>
  Array.isArray(v) &&
  v.every((day) => Array.isArray(day) && day.every((id) => typeof id === 'string'));

const isOption = (v: unknown) => isRecord(v) && isMenu(v.menu) && Array.isArray(v.cost);

function isOptimizeReply(v: unknown): v is OptimizeReply {
  if (!isRecord(v)) return false;
  if (v.error === 'restrictions')
    return Array.isArray(v.blockedSlots) && v.blockedSlots.every((s) => Number.isInteger(s));
  return typeof v.feasible === 'boolean' && isOption(v.plan) && isOption(v.cheapest);
}

export async function requestPlan(
  form: PlanForm,
  stock: Stock,
  prefs: Preferences,
): Promise<GenerationResult> {
  if (!isPlanForm(form) || !isStock(stock) || !isPrefs(prefs))
    throw new Error('Data perencanaan tidak valid.');
  const reply: unknown = await api('/api/v1/plans/optimize', {
    method: 'POST',
    body: {
      mode: form.mode,
      people: form.people,
      days: form.days,
      budget: form.budget,
      stock,
      prefs,
    },
  });
  if (!isOptimizeReply(reply)) throw new Error('Balasan optimizer tidak valid.');
  if (reply.error) return { error: 'restrictions', blockedSlots: reply.blockedSlots };
  const toPlan = (menu: string[][]): Plan => ({ ...form, prefs: structuredClone(prefs), menu });
  const plan = toPlan(reply.plan.menu);
  const cheapest = toPlan(reply.cheapest.menu);
  if (!isPlan(plan) || !isPlan(cheapest)) throw new Error('Menu dari optimizer tidak valid.');
  return { plan, cheapest, feasible: reply.feasible };
}
