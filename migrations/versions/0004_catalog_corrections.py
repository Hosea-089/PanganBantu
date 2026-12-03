"""Correct shipped catalog rows against the cited TKPI 2020 records.

- Telur: record ER002 (a fruit) -> HR002 "Telur ayam ras, segar"; values were already HR002.
- Tempe: record CP017 (ampas tahu kukus) -> CP077 "Tempe kedelai murni, mentah"; values unchanged.
- Tahu: values did not match any tofu record; now CP061 "Tahu, mentah".
- Kubis: DR113 is cauliflower; now DR114 "Kool merah, kool putih". Its fiber cell is shaded
  and illegible in the scan, so fiber comes from USDA FoodData Central 169975 (cabbage, raw).
- Kentang (BR013) fiber 0.4 -> 0.5; Wortel (DR166) BDD 100 -> 80.
- Recipe 4 (egg soup) used the chicken soto photo; soto now belongs to a chicken recipe.
New ingredients and recipes are added by `python -m backend.seed`.
"""

from alembic import op
import sqlalchemy as sa

revision = '0004_catalog_corrections'
down_revision = '0003_diet_flags'
branch_labels = None
depends_on = None

TKPI = 'Tabel Komposisi Pangan Indonesia 2020, Kementerian Kesehatan RI'
TKPI_USDA_FIBER = 'TKPI 2020 Kemenkes RI; serat: USDA FoodData Central 169975'

NEW = {
    'telur': {'nutrition_record': 'HR002'},
    'tempe': {'nutrition_record': 'CP077'},
    'tahu': {'nutrition_record': 'CP061', 'energy': 80, 'protein': 10.9, 'carbohydrate': .8, 'fat': 4.7, 'fiber': .1},
    'kol': {'nutrition_record': 'DR114', 'nutrition_source': TKPI_USDA_FIBER, 'energy': 29, 'protein': 1.4,
            'carbohydrate': 5.3, 'fat': .2, 'fiber': 2.5, 'bdd_percent': 75},
    'kentang': {'fiber': .5},
    'wortel': {'bdd_percent': 80},
}
OLD = {
    'telur': {'nutrition_record': 'ER002'},
    'tempe': {'nutrition_record': 'CP017'},
    'tahu': {'nutrition_record': 'CP024', 'energy': 148, 'protein': 13.8, 'carbohydrate': 4, 'fat': 8.8, 'fiber': .6},
    'kol': {'nutrition_record': 'DR113', 'nutrition_source': TKPI, 'energy': 25, 'protein': 2.4,
            'carbohydrate': 4.9, 'fat': .2, 'fiber': 1.6, 'bdd_percent': 57},
    'kentang': {'fiber': .4},
    'wortel': {'bdd_percent': 100},
}


def apply(values, image):
    for slug, fields in values.items():
        assignments = ', '.join(f'{field} = :{field}' for field in fields)
        op.execute(sa.text(f'UPDATE ingredients SET {assignments} WHERE slug = :slug').bindparams(slug=slug, **fields))
    op.execute(sa.text('UPDATE recipes SET image = :image WHERE id = 4').bindparams(image=image))


def upgrade():
    apply(NEW, '/assets/sup-sayur.jpg')


def downgrade():
    apply(OLD, '/assets/soto-ayam.jpg')
