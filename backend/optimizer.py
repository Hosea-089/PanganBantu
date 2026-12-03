"""Meal-plan optimizer using Google OR-Tools CP-SAT.

Decision variables: how many times each candidate recipe is served in each meal slot.
Hard constraints: every slot gets exactly one recipe per day; recipes that conflict with
allergies, avoided ingredients or the diet are never candidates; purchases are what the
recipes need minus the user's stock, never negative.

Objective (lexicographic, each stage fixes the optimum of the previous one):
1. Cheapest plan: minimise the upper-bound purchase cost. If even that exceeds the budget,
   the plan is infeasible and the cheapest plan is returned as an over-budget alternative.
2. Otherwise, within the budget: maximise variety (distinct recipes), balance repeats,
   prefer liked ingredients, prefer more protein, then minimise cost.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from ortools.sat.python import cp_model

QUANTITY_SCALE = 100  # quantities in 1/100 of the ingredient unit
PRICE_SCALE = 100  # prices in 1/100 Rupiah per unit
COST_SCALE = QUANTITY_SCALE * PRICE_SCALE
SLOT_COUNT = 3
STAGE_TIME_LIMIT_S = 0.8  # six stages stay within the 5 s target (NFR-001)


@dataclass(frozen=True)
class PlanRequest:
    people: int
    days: int
    budget: float
    stock: dict[str, float]
    liked: frozenset[str]
    avoided: frozenset[str]
    allergies: frozenset[str]
    diet: str


def round_half_up(value: float) -> int:
    """Match JavaScript Math.round, which the client uses for displayed totals."""
    return math.floor(value + 0.5)


def recipe_allowed(recipe: dict, ingredients: dict, request: PlanRequest) -> bool:
    for ingredient_id in recipe['items']:
        ingredient = ingredients[ingredient_id]
        if ingredient_id in request.avoided:
            return False
        if request.allergies.intersection(ingredient['allergens']):
            return False
        if request.diet == 'Vegetarian' and ingredient['meat']:
            return False
        if request.diet == 'Vegan' and ingredient['animal']:
            return False
    return True


def plan_cost(counts: dict[str, int], recipes: dict[str, dict], ingredients: dict, request: PlanRequest):
    """Exact (min, max) purchase cost, rounded per ingredient like the client's calculate()."""
    need: dict[str, float] = {}
    for recipe_id, count in counts.items():
        for ingredient_id, quantity in recipes[recipe_id]['items'].items():
            need[ingredient_id] = need.get(ingredient_id, 0) + quantity * request.people * count
    low = high = 0
    for ingredient_id, amount in need.items():
        buy = max(0.0, amount - request.stock.get(ingredient_id, 0))
        price_min, price_max = ingredients[ingredient_id]['price']
        low += round_half_up(buy * price_min)
        high += round_half_up(buy * price_max)
    return low, high


def schedule(counts: dict[str, int], days: int, preference: dict[str, int]) -> list[str]:
    """Order a slot's recipes over the days so repeats are spread out."""
    remaining = {recipe_id: n for recipe_id, n in counts.items() if n > 0}
    order: list[str] = []
    for _ in range(days):
        previous = order[-1] if order else None
        choices = sorted(
            remaining,
            key=lambda r: (r == previous and len(remaining) > 1, -remaining[r], -preference[r], r),
        )
        pick = choices[0]
        order.append(pick)
        remaining[pick] -= 1
        if not remaining[pick]:
            del remaining[pick]
    return order


class _Model:
    def __init__(self, candidates: list[list[dict]], ingredients: dict, request: PlanRequest):
        self.model = cp_model.CpModel()
        self.request = request
        self.candidates = candidates
        self.x: dict[str, cp_model.IntVar] = {}
        for slot, recipes in enumerate(candidates):
            for recipe in recipes:
                self.x[recipe['id']] = self.model.new_int_var(0, request.days, f"x_{recipe['id']}")
            self.model.add(sum(self.x[r['id']] for r in recipes) == request.days)

        used_ids = sorted({i for recipes in candidates for r in recipes for i in r['items']})
        cost_terms = []
        self.max_cost_bound = 0
        for ingredient_id in used_ids:
            uses = [
                (round(r['items'][ingredient_id] * QUANTITY_SCALE) * request.people, self.x[r['id']])
                for recipes in candidates
                for r in recipes
                if ingredient_id in r['items']
            ]
            upper_need = sum(q for q, _ in uses) * request.days
            stock = math.floor(request.stock.get(ingredient_id, 0) * QUANTITY_SCALE)
            buy = self.model.new_int_var(0, max(0, upper_need), f'buy_{ingredient_id}')
            self.model.add(buy >= sum(q * var for q, var in uses) - stock)
            price = round(ingredients[ingredient_id]['price'][1] * PRICE_SCALE)
            cost_terms.append(price * buy)
            self.max_cost_bound += price * max(0, upper_need)
        self.cost = sum(cost_terms)

        self.used = {}
        for recipe_id, var in self.x.items():
            flag = self.model.new_bool_var(f'used_{recipe_id}')
            self.model.add(var >= 1).only_enforce_if(flag)
            self.model.add(var == 0).only_enforce_if(~flag)
            self.used[recipe_id] = flag
        self.slot_peaks = []
        for slot, recipes in enumerate(candidates):
            peak = self.model.new_int_var(0, request.days, f'peak_{slot}')
            for recipe in recipes:
                self.model.add(self.x[recipe['id']] <= peak)
            self.slot_peaks.append(peak)

    def solve(self, objective, maximize: bool):
        if maximize:
            self.model.maximize(objective)
        else:
            self.model.minimize(objective)
        solver = cp_model.CpSolver()
        solver.parameters.max_time_in_seconds = STAGE_TIME_LIMIT_S
        solver.parameters.num_workers = 1  # deterministic results for identical requests
        status = solver.solve(self.model)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            return None
        value = solver.value(objective)
        self.model.clear_objective()
        return value, {recipe_id: solver.value(var) for recipe_id, var in self.x.items()}

    def fix(self, objective, value: int, maximize: bool):
        self.model.add(objective >= value if maximize else objective <= value)


def optimize(catalog: dict, request: PlanRequest) -> dict:
    ingredients = catalog['ingredients']
    recipes = {r['id']: r for r in catalog['recipes']}
    candidates = [
        [r for r in catalog['recipes'] if r['slot'] == slot and recipe_allowed(r, ingredients, request)]
        for slot in range(SLOT_COUNT)
    ]
    blocked = [slot for slot, options in enumerate(candidates) if not options]
    if blocked:
        return {'error': 'restrictions', 'blockedSlots': blocked}

    preference = {
        r['id']: sum(1 for i in r['items'] if i in request.liked) for options in candidates for r in options
    }

    def menu_for(counts: dict[str, int]) -> list[list[str]]:
        per_slot = [
            schedule({r['id']: counts[r['id']] for r in options}, request.days, preference)
            for options in candidates
        ]
        return [[per_slot[s][d] for s in range(SLOT_COUNT)] for d in range(request.days)]

    model = _Model(candidates, ingredients, request)
    cheapest = model.solve(model.cost, maximize=False)
    if cheapest is None:
        return {'error': 'timeout'}
    _, cheapest_counts = cheapest
    cheapest_cost = plan_cost(cheapest_counts, recipes, ingredients, request)
    result = {
        'cheapest': {'menu': menu_for(cheapest_counts), 'cost': list(cheapest_cost)},
        'feasible': cheapest_cost[1] <= request.budget,
    }
    if not result['feasible']:
        result['plan'] = result['cheapest']
        return result

    # Keep the solver's unrounded cost under budget with a margin for per-ingredient rounding.
    margin = len(ingredients)
    model.fix(model.cost, math.floor((request.budget - margin) * COST_SCALE), maximize=False)
    distinct = sum(model.used.values())
    balance = sum(model.slot_peaks)
    liked = sum(preference[r] * var for r, var in model.x.items())
    protein = sum(round(recipes[r]['nutrition'][1] * 10) * var for r, var in model.x.items())
    best_counts = cheapest_counts
    for objective, maximize in ((distinct, True), (balance, False), (liked, True), (protein, True), (model.cost, False)):
        solved = model.solve(objective, maximize)
        if solved is None:
            break
        value, best_counts = solved
        model.fix(objective, value, maximize)

    best_cost = plan_cost(best_counts, recipes, ingredients, request)
    if best_cost[1] > request.budget:
        best_counts, best_cost = cheapest_counts, cheapest_cost
    result['plan'] = {'menu': menu_for(best_counts), 'cost': list(best_cost)}
    return result
