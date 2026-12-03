/*
=============================
akg
--> Angka Kecukupan Gizi per kelompok umur (Permenkes 28/2019) dan perbandingan gizi rencana.
=============================
*/

import { getRecipe } from './calculations';
import type { Plan } from './types';

export const AKG_SOURCE =
  'Permenkes RI Nomor 28 Tahun 2019 tentang Angka Kecukupan Gizi yang Dianjurkan, Lampiran tabel energi dan zat gizi makro';
export const AKG_SOURCE_URL = 'https://peraturan.bpk.go.id/Details/138621';

export interface AkgGroup {
  id: string;
  label: string;
  /**
   * Per person per day, in the same order as Recipe.nutrition:
   * energi (kkal), protein, karbohidrat, lemak total, serat (g).
   */
  values: [number, number, number, number, number];
}

// Arguments follow the regulation's column order (energi, protein, lemak, karbohidrat, serat).
const group = (
  id: string,
  label: string,
  energy: number,
  protein: number,
  fat: number,
  carbohydrate: number,
  fiber: number,
): AkgGroup => ({ id, label, values: [energy, protein, carbohydrate, fat, fiber] });

export const akgGroups: AkgGroup[] = [
  group('anak-1-3', 'Anak 1–3 tahun', 1350, 20, 45, 215, 19),
  group('anak-4-6', 'Anak 4–6 tahun', 1400, 25, 50, 220, 20),
  group('anak-7-9', 'Anak 7–9 tahun', 1650, 40, 55, 250, 23),
  group('l-10-12', 'Laki-laki 10–12 tahun', 2000, 50, 65, 300, 28),
  group('l-13-15', 'Laki-laki 13–15 tahun', 2400, 70, 80, 350, 34),
  group('l-16-18', 'Laki-laki 16–18 tahun', 2650, 75, 85, 400, 37),
  group('l-19-29', 'Laki-laki 19–29 tahun', 2650, 65, 75, 430, 37),
  group('l-30-49', 'Laki-laki 30–49 tahun', 2550, 65, 70, 415, 36),
  group('l-50-64', 'Laki-laki 50–64 tahun', 2150, 65, 60, 340, 30),
  group('l-65-80', 'Laki-laki 65–80 tahun', 1800, 64, 50, 275, 25),
  group('l-80', 'Laki-laki 80+ tahun', 1600, 64, 45, 235, 22),
  group('p-10-12', 'Perempuan 10–12 tahun', 1900, 55, 65, 280, 27),
  group('p-13-15', 'Perempuan 13–15 tahun', 2050, 65, 70, 300, 29),
  group('p-16-18', 'Perempuan 16–18 tahun', 2100, 65, 70, 300, 29),
  group('p-19-29', 'Perempuan 19–29 tahun', 2250, 60, 65, 360, 32),
  group('p-30-49', 'Perempuan 30–49 tahun', 2150, 60, 60, 340, 30),
  group('p-50-64', 'Perempuan 50–64 tahun', 1800, 60, 50, 280, 25),
  group('p-65-80', 'Perempuan 65–80 tahun', 1550, 58, 45, 230, 22),
  group('p-80', 'Perempuan 80+ tahun', 1400, 58, 40, 200, 20),
];

export const defaultAkgGroup = 'p-19-29';
/** Labels in Recipe.nutrition order (matches the catalog API). */
export const nutrientLabels = ['Energi', 'Protein', 'Karbohidrat', 'Lemak', 'Serat'];

export function akgGroup(id: string | undefined): AkgGroup {
  return akgGroups.find((g) => g.id === id) ?? akgGroups.find((g) => g.id === defaultAkgGroup)!;
}

export function isAkgGroup(id: unknown): id is string {
  return typeof id === 'string' && akgGroups.some((g) => g.id === id);
}

/** Nutrition one participant receives on a day (one portion of each of the three meals). */
export function dailyNutrition(plan: Plan, day: number): AkgGroup['values'] {
  const total: AkgGroup['values'] = [0, 0, 0, 0, 0];
  for (const id of plan.menu[day]) {
    getRecipe(id).nutrition.forEach((n, i) => (total[i] += n));
  }
  return total;
}

/** Average nutrition per participant per day across the whole plan. */
export function averageNutrition(plan: Plan): AkgGroup['values'] {
  const total: AkgGroup['values'] = [0, 0, 0, 0, 0];
  plan.menu.forEach((_, d) => dailyNutrition(plan, d).forEach((n, i) => (total[i] += n)));
  return total.map((n) => n / plan.menu.length) as AkgGroup['values'];
}
