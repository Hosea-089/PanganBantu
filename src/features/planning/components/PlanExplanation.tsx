/*
=============================
PlanExplanation
--> Alasan rekomendasi: anggaran, batasan wajib, pemakaian stok, dan variasi menu.
=============================
*/

import { allowed, ingredients, recipes, rupiah } from '@/features/planning/model';
import type { Calculation, Plan } from '../types';

export function PlanExplanation({ plan, calc: c }: { plan: Plan; calc: Calculation }) {
  const names = (ids: string[]) => ids.map((id) => ingredients[id]?.name ?? id).join(', ');
  const used = new Set(plan.menu.flat()).size;
  const candidates = recipes.filter((r) => allowed(r, plan.prefs)).length;
  const stockUsed = c.lines.filter((l) => l.used > 0).length;
  return (
    <details className="panel plan-explanation" style={{ marginTop: 25 }}>
      <summary>
        <strong>Mengapa menu ini?</strong>
      </summary>
      <ul>
        <li>
          {c.max <= plan.budget
            ? `Batas atas estimasi ${rupiah(c.max)} tidak melebihi anggaran ${rupiah(plan.budget)}.`
            : `Tidak ada kombinasi dalam anggaran ${rupiah(plan.budget)}; ini alternatif termurah (${rupiah(c.max)}).`}
        </li>
        <li>
          Batasan wajib: pola makan {plan.prefs.diet}
          {plan.prefs.allergies.length ? `, alergi ${plan.prefs.allergies.join(', ')}` : ''}
          {plan.prefs.avoided.length ? `, menghindari ${names(plan.prefs.avoided)}` : ''}. Resep
          yang melanggar tidak pernah dipilih.
        </li>
        <li>
          {stockUsed
            ? `${stockUsed} bahan dari stok dipakai lebih dulu, menghemat hingga ${rupiah(c.savedMax)}.`
            : 'Tidak ada stok yang terpakai; seluruh kebutuhan masuk daftar belanja.'}
        </li>
        <li>
          {used} resep berbeda dipakai dari {candidates} resep yang memenuhi batasan
          {plan.prefs.liked.length ? `; bahan disukai (${names(plan.prefs.liked)}) diutamakan` : ''}
          .
        </li>
        <li>
          Disusun dengan optimasi CP-SAT (Google OR-Tools): pertama mencari biaya termurah, lalu
          dalam anggaran memaksimalkan variasi, bahan disukai, dan protein.
        </li>
      </ul>
    </details>
  );
}
