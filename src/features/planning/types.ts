/*
=============================
types
--> Kontrak tipe data fitur untuk mencegah bentuk data yang tidak sesuai.
=============================
*/

export interface PriceProvenance {
  source: string;
  sourceUrl: string;
  region: string;
  referenceQuantity: number;
  referenceUnit: string;
  observedFrom: string;
  observedTo: string;
  updatedAt: string;
}

export interface NutritionProvenance {
  source: string;
  sourceUrl: string;
  sourceRecord: string;
  servingSize: number;
  servingUnit: string;
  ediblePortionPercent: number;
}

export interface Ingredient {
  name: string;
  unit: 'g' | 'ml' | 'butir';
  category: string;
  price: [number, number];
  icon: string;
  allergens?: string[];
  /** Any animal-derived ingredient; excluded for Vegan. */
  animal?: boolean;
  /** Meat, poultry or fish; excluded for Vegetarian. */
  meat?: boolean;
  priceSource?: PriceProvenance;
  nutritionSource?: NutritionProvenance;
}

export interface Catalog {
  ingredients: Record<string, Ingredient>;
  recipes: Recipe[];
  slots: string[];
}

export interface Recipe {
  id: string;
  name: string;
  slot: number;
  image: string;
  time: number;
  items: Record<string, number>;
  nutrition: [number, number, number, number, number];
  steps: string[];
  servings?: number;
}

export interface Preferences {
  liked: string[];
  avoided: string[];
  allergies: string[];
  diet: string;
}

export interface PlanForm {
  mode: string;
  people: number;
  days: number;
  start: string;
  budget: number;
  /** AKG reference group id (Permenkes 28/2019) used for the nutrition comparison. */
  group?: string;
}

export interface Plan extends PlanForm {
  menu: string[][];
  prefs: Preferences;
  alternative?: boolean;
}

export type Stock = Record<string, number>;
export type ShoppingChecks = Record<string, boolean>;

export interface CostLine {
  id: string;
  need: number;
  used: number;
  buy: number;
  min: number;
  max: number;
}

export interface MealCost {
  d: number;
  s: number;
  id: string;
  lines: CostLine[];
  min: number;
  max: number;
}

export interface Calculation {
  lines: CostLine[];
  meals: MealCost[];
  min: number;
  max: number;
  savedMin: number;
  savedMax: number;
}

export type GenerationResult =
  | {
      error: 'restrictions';
      blockedSlots: number[];
      plan?: never;
      cheapest?: never;
      feasible?: never;
    }
  | { error?: never; blockedSlots?: never; plan: Plan; cheapest: Plan; feasible: boolean };

/** Response of POST /api/v1/plans/optimize (menus only; the client prices them). */
export type OptimizeReply =
  | { error: 'restrictions'; blockedSlots: number[] }
  | {
      error?: never;
      feasible: boolean;
      plan: { menu: string[][]; cost: [number, number] };
      cheapest: { menu: string[][]; cost: [number, number] };
    };
