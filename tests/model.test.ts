import assert from 'node:assert/strict';
import test from 'node:test';
import {
  akgGroup,
  allowed,
  averageNutrition,
  calculate,
  dailyNutrition,
  defaultForm,
  defaultPrefs,
  demoStock,
  ingredients,
  nutrient,
  today,
} from '../src/features/planning/model';
import { installCatalog } from '../src/features/planning/catalog';
import type { Plan, Recipe } from '../src/features/planning/types';
import { testCatalog } from './catalog-fixture';

installCatalog(testCatalog);

// Plan generation is tested against the CP-SAT optimizer in backend/test_optimizer.py.
const plan = (overrides: Partial<Plan> = {}): Plan => ({
  ...defaultForm,
  prefs: defaultPrefs,
  menu: [
    ['nasi-telur', 'tahu', 'ayam'],
    ['bubur-sayur', 'sup-telur', 'tempe-bayam'],
    ['nasi-telur', 'tahu', 'tempe-bayam'],
  ],
  ...overrides,
});

test('daily, meal and grocery totals agree; stock is never counted twice', () => {
  const p = plan(),
    c = calculate(p, demoStock);
  for (const key of ['min', 'max'] as const)
    assert.equal(
      c[key],
      c.meals.reduce((n, m) => n + m[key], 0),
    );
  for (const l of c.lines) {
    assert.equal(l.buy, Math.max(0, l.need - (demoStock[l.id] || 0)));
    assert.equal(l.used, Math.min(l.need, demoStock[l.id] || 0));
    // Per-unit prices are fractional; each ingredient's purchase total is rounded to whole Rupiah.
    assert.equal(l.min, Math.round(l.buy * ingredients[l.id].price[0]));
    assert.equal(l.max, Math.round(l.buy * ingredients[l.id].price[1]));
  }
});

test('scaled portions exactly scale total ingredients', () => {
  const a = calculate(plan({ people: 1 })),
    b = calculate(plan({ people: 4 }));
  for (let i = 0; i < a.lines.length; i++) {
    assert.equal(a.lines[i].need * 4, b.lines[i].need);
    assert.equal(b.lines[i].max, Math.round(b.lines[i].buy * ingredients[b.lines[i].id].price[1]));
  }
  // Rounding happens per ingredient, so scaled totals may differ by under 2 Rupiah per line.
  assert.ok(Math.abs(a.max * 4 - b.max) < 2 * a.lines.length);
});

test('diet rules come from ingredient data, not hard-coded IDs', () => {
  const custom = (items: Record<string, number>): Recipe => ({
    ...testCatalog.recipes[0],
    id: 'x',
    items,
  });
  const egg = custom({ beras: 100, telur: 1 });
  const fish = custom({ beras: 100, ikan: 80 });
  const veggie = custom({ beras: 100, wortel: 50 });
  const prefs = (diet: string) => ({ ...defaultPrefs, diet });
  assert.equal(allowed(egg, prefs('Vegetarian')), true);
  assert.equal(allowed(egg, prefs('Vegan')), false);
  assert.equal(allowed(fish, prefs('Vegetarian')), false);
  assert.equal(allowed(veggie, prefs('Vegan')), true);
  assert.equal(allowed(egg, { ...defaultPrefs, allergies: ['Telur'] }), false);
  assert.equal(allowed(veggie, { ...defaultPrefs, avoided: ['wortel'] }), false);
});

test('surplus pantry cannot make purchases negative', () => {
  const stock = Object.fromEntries(Object.keys(ingredients).map((id) => [id, 100000]));
  const c = calculate(plan(), stock);
  assert.equal(c.min, 0);
  assert.equal(c.max, 0);
  assert.ok(c.lines.every((l) => l.buy === 0));
});

test('fractional pantry quantities preserve integer Rupiah totals', () => {
  const stock = { beras: 175.13, wortel: 33.33, tahu: 3.17 };
  const c = calculate(plan(), stock);
  for (const key of ['min', 'max'] as const) {
    assert.ok(Number.isInteger(c[key]));
    assert.equal(
      c[key],
      c.meals.reduce((n, m) => n + m[key], 0),
    );
    assert.equal(
      c[key],
      c.lines.reduce((n, l) => n + l[key], 0),
    );
  }
});

test('nutrition per participant sums the three meals and compares with AKG', () => {
  const p = plan();
  assert.deepEqual(dailyNutrition(p, 0), [300, 12, 60, 6, 9]);
  assert.deepEqual(averageNutrition(p), [300, 12, 60, 6, 9]);
  assert.equal(akgGroup('l-19-29').values[0], 2650);
  // values follow Recipe.nutrition order: energy, protein, carbohydrate, fat, fiber.
  assert.deepEqual(akgGroup('p-19-29').values, [2250, 60, 360, 65, 32]);
  assert.equal(akgGroup('unknown').id, 'p-19-29');
});

test('nutrition values are rounded for display', () => {
  assert.equal(nutrient(410.600308, 0), '411 kkal');
  assert.equal(nutrient(14.760824799999998, 1), '14,8 g');
});

test('default start date is today, not a fixed date', () => {
  assert.equal(today(new Date(2026, 11, 3, 23, 30)), '2026-12-03');
  assert.equal(defaultForm.start, today());
});

test('ingredient categories come from catalog data, including new ones', async () => {
  const { ingredientCategories, getCatalog } = await import('../src/features/planning/catalog');
  assert.deepEqual(ingredientCategories(), ['Sayuran', 'Protein', 'Bahan Pokok']);
  const saved = getCatalog();
  installCatalog({
    ...saved,
    ingredients: {
      ...saved.ingredients,
      pisang: { ...saved.ingredients.wortel, name: 'Pisang', category: 'Buah' },
      garam: { ...saved.ingredients.wortel, name: 'Garam', category: 'Lainnya' },
    },
  });
  try {
    assert.deepEqual(ingredientCategories(), [
      'Sayuran',
      'Protein',
      'Bahan Pokok',
      'Buah',
      'Lainnya',
    ]);
  } finally {
    installCatalog(saved);
  }
});
