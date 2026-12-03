import itertools
import random
import time

import pytest
from sqlalchemy import select

from backend.models import Ingredient, Recipe, RecipeIngredient
from backend.optimizer import PlanRequest, optimize, plan_cost
from backend.test_api import DEFAULT_PREFS, client  # noqa: F401  (pytest fixture)

BASE = {
    'mode': 'Keluarga',
    'people': 2,
    'days': 3,
    'budget': 150000,
    'stock': {'beras': 1000, 'telur': 4, 'wortel': 300},
    'prefs': DEFAULT_PREFS,
}


def post(api, **changes):
    return api.post('/api/v1/plans/optimize', json={**BASE, **changes})


def request_for(body):
    prefs = body['prefs']
    return PlanRequest(
        people=body['people'],
        days=body['days'],
        budget=body['budget'],
        stock=body['stock'],
        liked=frozenset(prefs['liked']),
        avoided=frozenset(prefs['avoided']),
        allergies=frozenset(prefs['allergies']),
        diet=prefs['diet'],
    )


def counts(menu):
    result = {}
    for recipe_id in itertools.chain.from_iterable(menu):
        result[recipe_id] = result.get(recipe_id, 0) + 1
    return result


def test_every_duration_gets_three_slot_matched_meals_per_day(client):
    api, _ = client
    catalog = api.get('/api/v1/catalog').json()
    slot_of = {r['id']: r['slot'] for r in catalog['recipes']}
    for days in range(1, 8):
        result = post(api, days=days, budget=10**7).json()
        assert result['feasible']
        menu = result['plan']['menu']
        assert len(menu) == days
        assert all([slot_of[r] for r in day] == [0, 1, 2] for day in menu)


def test_cheapest_plan_matches_exhaustive_enumeration(client):
    api, _ = client
    catalog = api.get('/api/v1/catalog').json()
    recipes = {r['id']: r for r in catalog['recipes']}
    body = {**BASE, 'days': 2, 'stock': {'beras': 150, 'tempe': 100}}
    request = request_for(body)
    by_slot = [[r['id'] for r in catalog['recipes'] if r['slot'] == s] for s in range(3)]
    best = min(
        plan_cost(counts([[a[d], b[d], c[d]] for d in range(2)]), recipes, catalog['ingredients'], request)[1]
        for a in itertools.product(by_slot[0], repeat=2)
        for b in itertools.product(by_slot[1], repeat=2)
        for c in itertools.product(by_slot[2], repeat=2)
    )
    result = optimize(catalog, request)
    assert result['cheapest']['cost'][1] == best


def test_recommended_plan_stays_in_budget_and_prefers_variety(client):
    api, _ = client
    result = post(api, days=6, budget=10**7).json()
    assert result['feasible']
    assert result['plan']['cost'][1] <= 10**7
    used = counts(result['plan']['menu'])
    assert len(used) == 15  # every recipe of every slot appears
    assert max(used.values()) == 2  # repeats are balanced over six days
    assert all(day[0] != nxt[0] for day, nxt in zip(result['plan']['menu'], result['plan']['menu'][1:]))


def test_liked_ingredient_wins_ties(client):
    api, _ = client
    result = post(api, days=1, budget=10**7, prefs={**DEFAULT_PREFS, 'liked': ['tempe']}).json()
    breakfast, _, dinner = result['plan']['menu'][0]
    catalog = api.get('/api/v1/catalog').json()
    items = {r['id']: r['items'] for r in catalog['recipes']}
    assert 'tempe' in items[breakfast] and 'tempe' in items[dinner]


def test_tiny_budget_is_infeasible_and_returns_cheapest_alternative(client):
    api, _ = client
    result = post(api, budget=1000).json()
    assert result['feasible'] is False
    assert result['plan'] == result['cheapest']
    assert result['cheapest']['cost'][1] > 1000


def test_restrictions_are_hard_constraints(client):
    api, _ = client
    catalog = api.get('/api/v1/catalog').json()
    items = {r['id']: r['items'] for r in catalog['recipes']}

    no_rice = post(api, prefs={**DEFAULT_PREFS, 'avoided': ['beras']}).json()
    assert no_rice == {'error': 'restrictions', 'blockedSlots': [1, 2]}  # breakfast has rice-free recipes

    egg_free = post(api, days=7, budget=10**7, prefs={**DEFAULT_PREFS, 'allergies': ['Telur']}).json()
    assert all('telur' not in items[r] for day in egg_free['plan']['menu'] for r in day)

    animal = {'telur', 'ayam', 'kembung', 'tongkol'}
    vegan = post(api, days=7, budget=10**7, prefs={**DEFAULT_PREFS, 'diet': 'Vegan'}).json()
    assert all(not animal & set(items[r]) for day in vegan['plan']['menu'] for r in day)

    vegetarian = post(api, days=7, budget=10**7, prefs={**DEFAULT_PREFS, 'diet': 'Vegetarian'}).json()
    assert any('telur' in items[r] for day in vegetarian['plan']['menu'] for r in day)
    assert all(not {'ayam', 'kembung', 'tongkol'} & set(items[r]) for day in vegetarian['plan']['menu'] for r in day)

    fish_free = post(api, days=7, budget=10**7, prefs={**DEFAULT_PREFS, 'allergies': ['Ikan']}).json()
    assert all(not {'kembung', 'tongkol'} & set(items[r]) for day in fish_free['plan']['menu'] for r in day)


def test_vegetarian_excludes_meat_from_data_flags(client):
    api, session_factory = client
    with session_factory() as session:
        tempe = session.scalar(select(Ingredient).where(Ingredient.slug == 'tempe'))
        tempe.animal = True
        tempe.meat = True  # pretend tempe were meat to exercise the flag
        session.commit()
    catalog = api.get('/api/v1/catalog').json()
    items = {r['id']: r['items'] for r in catalog['recipes']}
    result = post(api, days=7, budget=10**7, prefs={**DEFAULT_PREFS, 'diet': 'Vegetarian'}).json()
    assert all('tempe' not in items[r] for day in result['plan']['menu'] for r in day)


def test_catalog_rejects_meat_not_marked_animal(client):
    api, session_factory = client
    with session_factory() as session:
        session.scalar(select(Ingredient).where(Ingredient.slug == 'tahu')).meat = True
        session.commit()
    assert 'tahu' not in api.get('/api/v1/catalog').json()['ingredients']


def test_recipe_quantities_are_served_per_portion(client):
    api, session_factory = client
    before = next(r for r in api.get('/api/v1/catalog').json()['recipes'] if r['id'] == '1')
    with session_factory() as session:
        recipe = session.get(Recipe, 1)
        recipe.servings = 2
        for row in session.scalars(select(RecipeIngredient).where(RecipeIngredient.recipe_id == 1)):
            row.quantity *= 2
            row.grams *= 2
        session.commit()
    after = next(r for r in api.get('/api/v1/catalog').json()['recipes'] if r['id'] == '1')
    assert after['items'] == pytest.approx(before['items'])
    assert after['nutrition'] == pytest.approx(before['nutrition'])


def test_surplus_stock_never_makes_costs_negative(client):
    api, _ = client
    result = post(api, stock={'beras': 10**6, 'wortel': 10**6}).json()
    assert result['plan']['cost'][0] >= 0
    assert 'beras' not in str(result)  # menu ids only; rice is fully covered by stock


def test_optimize_input_validation(client):
    api, _ = client
    assert post(api, stock={'unknown': 1}).status_code == 422
    assert post(api, prefs={**DEFAULT_PREFS, 'liked': ['unknown']}).status_code == 422
    assert post(api, mode='Individu', people=2).status_code == 422
    assert post(api, days=8).status_code == 422
    assert post(api, budget=0).status_code == 422
    assert post(api, stock={'beras': -1}).status_code == 422


def test_large_catalog_solves_within_five_seconds():
    rng = random.Random(7)
    ingredients = {
        f'i{k}': {'price': [p := rng.uniform(5, 40), p * 1.1], 'allergens': [], 'animal': False, 'meat': False}
        for k in range(40)
    }
    recipes = [
        {
            'id': str(n),
            'slot': n % 3,
            'items': {f'i{k}': rng.randint(20, 150) for k in rng.sample(range(40), 5)},
            'nutrition': [400, rng.uniform(5, 30), 0, 0, 0],
        }
        for n in range(150)
    ]
    request = PlanRequest(
        people=100, days=7, budget=10**9, stock={}, liked=frozenset(), avoided=frozenset(),
        allergies=frozenset(), diet='Bebas',
    )
    started = time.perf_counter()
    result = optimize({'ingredients': ingredients, 'recipes': recipes}, request)
    assert time.perf_counter() - started < 5
    assert result['feasible']
    assert len(counts(result['plan']['menu'])) == 21
