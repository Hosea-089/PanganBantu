/*
=============================
NutritionSummary
--> Gizi per orang pada hari terpilih dan rata-rata rencana dibandingkan AKG.
=============================
*/

import {
  AKG_SOURCE,
  AKG_SOURCE_URL,
  akgGroup,
  averageNutrition,
  dailyNutrition,
  nutrient,
  nutrientLabels,
} from '@/features/planning/model';
import { Badge } from '@/shared/ui/Badge';
import { Note } from '@/shared/ui/Note';
import type { Plan } from '../types';

const LOW_COVERAGE = 0.7;

export function NutritionSummary({ plan, day }: { plan: Plan; day: number }) {
  const group = akgGroup(plan.group);
  const today = dailyNutrition(plan, day);
  const average = averageNutrition(plan);
  const pct = (value: number, i: number) => value / group.values[i];
  const low = nutrientLabels.filter((_, i) => pct(average[i], i) < LOW_COVERAGE);
  return (
    <div className="panel nutrition-summary" style={{ marginTop: 25 }}>
      <div className="section-title" style={{ marginTop: 0 }}>
        <h2>Gizi per orang dibandingkan AKG</h2>
        <Badge color="gray">{group.label}</Badge>
      </div>
      <p className="muted">
        Hari {day + 1}: satu porsi sarapan, makan siang, dan makan malam. Persentase membandingkan
        dengan kebutuhan harian satu orang.
      </p>
      <div className="nutrition-full">
        {today.map((value, i) => (
          <div key={nutrientLabels[i]}>
            <strong>{nutrient(value, i)}</strong>
            {nutrientLabels[i]} · {Math.round(pct(value, i) * 100)}% dari{' '}
            {nutrient(group.values[i], i)}
          </div>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>
        Rata-rata {plan.menu.length} hari:{' '}
        {average.map((v, i) => `${nutrientLabels[i]} ${Math.round(pct(v, i) * 100)}%`).join(' · ')}
      </p>
      {low.length > 0 && (
        <Note warning>
          Rata-rata {low.join(', ').toLowerCase()} masih di bawah {LOW_COVERAGE * 100}% AKG. Menu
          katalog tidak menghitung minyak, bumbu, minuman, camilan, atau buah tambahan; lengkapi di
          luar rencana ini bila diperlukan.
        </Note>
      )}
      <p className="muted" style={{ fontSize: 10 }}>
        Acuan:{' '}
        <a href={AKG_SOURCE_URL} target="_blank" rel="noreferrer">
          {AKG_SOURCE}
        </a>
        . Nilai gizi bahan dari TKPI 2020. Informasi umum, bukan diagnosis atau terapi diet medis.
      </p>
    </div>
  );
}
