"""Idempotently seed sourced BPS 2025 and TKPI 2020 catalog observations.

Prices: national rural monthly consumer prices for 2025; price_min/price_max are the lowest
and highest monthly national values in the cited BPS table.
Nutrition: per 100 g edible portion (BDD) from the cited TKPI 2020 record.
Existing rows are never overwritten here; corrections to shipped rows go through migrations.
"""
import json
from sqlalchemy import select
from .main import Sessions
from .models import Ingredient, Recipe, RecipeIngredient

BPS = 'BPS Statistik Harga Konsumen Perdesaan Kelompok Makanan 2025 (Publikasi 06200.26006)'
BPS_URL = 'https://www.bps.go.id/id/publication/2026/04/24/bf06c6b8d3adfdefce0a9032/statistik-harga-konsumen-perdesaan-kelompok-makanan-2025.html'
TKPI = 'Tabel Komposisi Pangan Indonesia 2020, Kementerian Kesehatan RI'
TKPI_URL = 'https://repository.kemkes.go.id/book/668'
# TKPI DR114 prints cabbage fiber in a shaded (imputed) cell that is illegible in the scan.
TKPI_USDA_FIBER = 'TKPI 2020 Kemenkes RI; serat: USDA FoodData Central 169975'
SI_SOURCE = 'SI conversion: 1 kg = 1000 g'
SI_URL = 'https://www.nist.gov/pml/owm/si-units'
EGG_SOURCE = 'USDA FoodData Central: 50 g edible egg; TKPI 2020 BDD: 89%'
EGG_URL = 'https://fdc.nal.usda.gov/food-search/?query=egg%20whole%20raw&type=SR%20Legacy'
EGG_GRAMS = 56.18

# (name, slug, unit, category, BPS table, BPS item, price min, price max, TKPI record,
#  energy kkal, protein g, carbohydrate g, fat g, fiber g, BDD %, allergens, animal, meat)
ROWS = [
    ('Beras', 'beras', 'g', 'Bahan Pokok', '1.1', 'Beras', 15588, 16198, 'AR001', 357, 8.4, 77.1, 1.7, .2, 100, [], False, False),
    ('Telur', 'telur', 'butir', 'Protein', '1.41', 'Telur', 33732, 35833, 'HR002', 154, 12.4, .7, 10.8, 0, 89, ['Telur'], True, False),
    ('Tahu', 'tahu', 'g', 'Protein', '1.83', 'Tahu', 13052, 13220, 'CP061', 80, 10.9, .8, 4.7, .1, 100, ['Kedelai'], False, False),
    ('Tempe', 'tempe', 'g', 'Protein', '1.82', 'Tempe', 15804, 16080, 'CP077', 201, 20.8, 13.5, 8.8, 1.4, 100, ['Kedelai'], False, False),
    ('Wortel', 'wortel', 'g', 'Sayuran', '1.65', 'Wortel', 19813, 23085, 'DR166', 36, 1, 7.9, .6, 1, 80, [], False, False),
    ('Bayam', 'bayam', 'g', 'Sayuran', '1.50', 'Bayam', 11521, 11992, 'DR008', 16, .9, 2.9, .4, .7, 71, [], False, False),
    ('Kubis', 'kol', 'g', 'Sayuran', '1.51', 'Kubis', 13485, 14315, 'DR114', 29, 1.4, 5.3, .2, 2.5, 75, [], False, False),
    ('Kentang', 'kentang', 'g', 'Sayuran', '1.53', 'Kentang', 21254, 22520, 'BR013', 62, 2.1, 13.5, .2, .5, 85, [], False, False),
    ('Singkong', 'singkong', 'g', 'Bahan Pokok', '1.9', 'Ketela Pohon', 7025, 7198, 'BR016', 154, 1, 36.8, .3, .9, 85, [], False, False),
    ('Daging Ayam', 'ayam', 'g', 'Protein', '1.12', 'Daging Ayam Ras', 40557, 44034, 'FR005', 298, 18.2, 0, 25, 0, 58, [], True, True),
    ('Ikan Kembung', 'kembung', 'g', 'Protein', '1.16', 'Ikan Kembung', 36368, 40161, 'GR050', 125, 21.3, 2.2, 3.4, 0, 80, ['Ikan'], True, True),
    ('Ikan Tongkol', 'tongkol', 'g', 'Protein', '1.20', 'Ikan Tongkol', 32056, 35301, 'GR070', 100, 13.7, 8, 1.5, 0, 100, ['Ikan'], True, True),
    ('Kacang Hijau', 'kacang-hijau', 'g', 'Protein', '1.79', 'Kacang Hijau', 26545, 28319, 'CR014', 323, 22.9, 56.8, 1.5, 7.5, 100, [], False, False),
    ('Kangkung', 'kangkung', 'g', 'Sayuran', '1.49', 'Kangkung', 10290, 10751, 'DR100', 28, 3.4, 3.9, .7, 2, 60, [], False, False),
    ('Kacang Panjang', 'kacang-panjang', 'g', 'Sayuran', '1.52', 'Kacang Panjang', 11993, 12690, 'DR097', 31, 2.3, 5.3, .1, 2.7, 92, [], False, False),
    ('Sawi Hijau', 'sawi-hijau', 'g', 'Sayuran', '1.57', 'Sawi Hijau', 12608, 13408, 'DR016', 20, 1.7, 3.4, .4, 1.2, 100, [], False, False),
    ('Tomat', 'tomat', 'g', 'Sayuran', '1.58', 'Tomat Sayur', 15526, 23296, 'DR161', 24, 1.3, 4.7, .5, 1.5, 100, [], False, False),
    ('Terung', 'terung', 'g', 'Sayuran', '1.61', 'Terung', 10945, 11933, 'DR159', 25, 2.1, 5.3, .1, .5, 100, [], False, False),
    ('Tauge', 'tauge', 'g', 'Sayuran', '1.63', 'Tauge/Kecambah', 17736, 18762, 'DR148', 34, 3.7, 4.3, 1.2, 1.1, 100, [], False, False),
    ('Buncis', 'buncis', 'g', 'Sayuran', '1.64', 'Buncis', 17274, 18734, 'DR013', 34, 2.4, 7.2, .3, 1.9, 90, [], False, False),
    ('Pisang', 'pisang', 'g', 'Buah', '1.70', 'Pisang', 12444, 12724, 'ER074', 108, 1, 24.3, .8, 1.9, 75, [], False, False),
]

# (id, name, slot, image, minutes, instructions, {slug: quantity per serving})
RECIPES = [
    (1, 'Bubur Beras & Sayuran', 'breakfast', '/assets/bubur-sayur.jpg', 30, 'Cuci beras. Rebus dengan air sekitar 6 kali volume beras sambil diaduk hingga menjadi bubur. Cuci dan potong wortel serta bayam. Masukkan wortel ke bubur, masak sampai empuk. Tambahkan bayam, masak sebentar sampai matang, lalu bagi ke mangkuk.', {'beras': 70, 'wortel': 60, 'bayam': 40}),
    (2, 'Nasi Tumis Tempe Wortel', 'breakfast', '/assets/nasi-tempe.jpg', 20, 'Masak beras hingga matang. Potong tempe dan wortel kecil-kecil. Tambahkan wortel dan sedikit air, masak sampai empuk. Masukkan tempe dan masak hingga seluruh bahan matang. Sajikan bersama nasi sesuai jumlah porsi.', {'beras': 75, 'tempe': 80, 'wortel': 50}),
    (3, 'Tumis Tahu Sayur & Nasi', 'lunch', '/assets/tumis-tahu.jpg', 25, 'Masak beras. Cuci sayuran dan potong bersama tahu. Masak wortel dengan sedikit air hingga empuk. Tambahkan kubis dan tahu. Aduk perlahan sampai matang. Sajikan dengan nasi dan bagi rata sesuai jumlah porsi.', {'beras': 85, 'tahu': 120, 'wortel': 60, 'kol': 60}),
    (4, 'Sup Telur Sayuran & Nasi', 'lunch', '/assets/sup-sayur.jpg', 25, 'Masak beras. Cuci dan potong wortel serta kubis. Rebus wortel hingga empuk. Masukkan kubis dan telur kocok sedikit demi sedikit. Aduk hingga telur matang. Sajikan dengan nasi sesuai jumlah porsi.', {'beras': 85, 'telur': 1, 'wortel': 60, 'kol': 60}),
    (5, 'Tempe panggang & sayur bening', 'dinner', '/assets/tempe.jpg', 25, 'Masak beras. Iris tempe, cuci dan potong bayam serta wortel. Panggang tempe di wajan sampai matang di kedua sisi. Rebus air dengan wortel. Tambahkan bayam, masak sampai matang. Sajikan nasi, tempe, dan sayur bening sesuai jumlah porsi.', {'beras': 80, 'tempe': 100, 'bayam': 80, 'wortel': 40}),
    (6, 'Sup Kentang Sayur & Nasi', 'dinner', '/assets/sup-sayur.jpg', 30, 'Masak beras. Kupas kentang, cuci dan potong semua sayuran. Rebus kentang dan wortel hingga empuk. Masukkan kubis. Masak hingga semua sayuran matang. Bagi sup dan nasi sesuai jumlah porsi, sajikan hangat.', {'beras': 70, 'kentang': 100, 'wortel': 60, 'kol': 60}),
    (7, 'Bubur Kacang Hijau & Pisang', 'breakfast', '/assets/bubur-kacang-hijau.svg', 60, 'Cuci kacang hijau dan rendam minimal 2 jam. Rebus dengan air sekitar 5 kali volumenya hingga kacang pecah dan lunak, tambahkan air bila mengering. Kupas dan potong pisang. Bagi bubur ke mangkuk dan sajikan dengan pisang.', {'kacang-hijau': 50, 'pisang': 100}),
    (8, 'Singkong Rebus, Telur & Tomat', 'breakfast', '/assets/singkong-telur.svg', 35, 'Kupas singkong, buang bagian tengah yang berserat, potong, lalu cuci. Rebus singkong hingga empuk. Rebus telur sekitar 10 menit hingga matang. Cuci dan iris tomat. Sajikan singkong, telur, dan tomat sesuai jumlah porsi.', {'singkong': 150, 'telur': 1, 'tomat': 60}),
    (9, 'Nasi Tim Telur & Sawi', 'breakfast', '/assets/nasi-tim-sawi.svg', 35, 'Cuci beras dan masak dengan air sedikit lebih banyak dari nasi biasa hingga setengah matang. Pindahkan ke mangkuk tahan panas, pecahkan telur di atasnya, lalu kukus hingga nasi dan telur matang. Cuci dan potong sawi, kukus atau rebus sebentar. Sajikan bersama nasi tim.', {'beras': 75, 'telur': 1, 'sawi-hijau': 70}),
    (10, 'Soto Ayam Sayur & Nasi', 'lunch', '/assets/soto-ayam.jpg', 45, 'Masak beras. Rebus ayam dengan air hingga matang, angkat lalu suwir, simpan kuahnya. Cuci kubis dan tauge, iris kubis. Didihkan kembali kuah, masukkan kubis hingga layu. Siram tauge, kubis, dan ayam suwir dengan kuah panas. Sajikan dengan nasi sesuai jumlah porsi.', {'beras': 85, 'ayam': 70, 'kol': 40, 'tauge': 40}),
    (11, 'Ikan Kembung Kuah Tomat & Kangkung', 'lunch', '/assets/ikan-kangkung.svg', 35, 'Masak beras. Bersihkan ikan kembung, buang insang dan isi perut, lalu cuci. Didihkan air dengan irisan tomat, masukkan ikan dan masak hingga matang. Petik dan cuci kangkung, rebus sebentar hingga layu. Sajikan ikan berkuah, kangkung, dan nasi sesuai jumlah porsi.', {'beras': 85, 'kembung': 100, 'kangkung': 100, 'tomat': 40}),
    (12, 'Sayur Bening Tahu Kacang Panjang', 'lunch', '/assets/sup-sayur.jpg', 25, 'Masak beras. Potong tahu dadu, potong kacang panjang dan wortel. Didihkan air, masukkan wortel dan kacang panjang hingga hampir empuk. Tambahkan tahu dan masak sampai semua matang. Sajikan dengan nasi sesuai jumlah porsi.', {'beras': 85, 'tahu': 100, 'kacang-panjang': 70, 'wortel': 40}),
    (13, 'Ayam Masak Tomat, Buncis & Nasi', 'dinner', '/assets/ayam-kecap.jpg', 40, 'Masak beras. Potong ayam dan cuci. Cuci dan potong tomat serta buncis. Masak ayam dengan sedikit air dan tomat hingga ayam matang dan kuah mengental. Tambahkan buncis, masak hingga empuk. Sajikan dengan nasi sesuai jumlah porsi.', {'beras': 80, 'ayam': 80, 'tomat': 60, 'buncis': 60}),
    (14, 'Pindang Tongkol & Terung Rebus', 'dinner', '/assets/pindang-tongkol.svg', 35, 'Masak beras. Bersihkan ikan tongkol, potong, dan cuci. Rebus tongkol dengan air dan irisan tomat hingga matang. Potong terung, rebus atau kukus hingga lunak. Sajikan tongkol berkuah, terung, dan nasi sesuai jumlah porsi.', {'beras': 80, 'tongkol': 80, 'terung': 80, 'tomat': 30}),
    (15, 'Tempe Kukus, Tauge & Sawi', 'dinner', '/assets/nasi-tempe.jpg', 25, 'Masak beras. Potong tempe dan kukus hingga matang. Cuci tauge dan sawi, potong sawi. Rebus sawi sebentar, lalu tauge beberapa detik hingga layu. Sajikan tempe, sayuran, dan nasi sesuai jumlah porsi.', {'beras': 80, 'tempe': 80, 'tauge': 60, 'sawi-hijau': 60}),
]


def ingredient_row(row):
    (name, slug, unit, category, table, bps_item, pmin, pmax, record,
     energy, protein, carb, fat, fiber, bdd, allergens, animal, meat) = row
    egg = slug == 'telur'
    return Ingredient(
        slug=slug, name=name, unit=unit, category=category, allergens=json.dumps(allergens),
        animal=animal, meat=meat, price_min=pmin, price_max=pmax, price_raw_unit='kg',
        price_reference_quantity=1, price_to_unit_factor=EGG_GRAMS / 1000 if egg else .001,
        price_conversion_source=EGG_SOURCE if egg else SI_SOURCE,
        price_conversion_source_url=EGG_URL if egg else SI_URL,
        price_source=f'{BPS}; Tabel {table}: {bps_item}', price_source_url=BPS_URL,
        price_region='Nasional (perdesaan)', price_from='2025-01-01', price_to='2025-12-31',
        price_updated='2026-04-24',
        nutrition_source=TKPI_USDA_FIBER if record == 'DR114' else TKPI,
        nutrition_source_url=TKPI_URL, nutrition_record=record, serving_size_g=100,
        bdd_percent=bdd, energy=energy, protein=protein, carbohydrate=carb, fat=fat, fiber=fiber,
    )


def seed(session_factory=Sessions):
    with session_factory() as s:
        for row in ROWS:
            if not s.scalar(select(Ingredient).where(Ingredient.slug == row[1])):
                s.add(ingredient_row(row))
        s.flush()
        for rid, name, slot, image, minutes, instructions, items in RECIPES:
            if s.get(Recipe, rid):
                continue
            ingredients = {slug: s.scalar(select(Ingredient).where(Ingredient.slug == slug)) for slug in items}
            if any(item is None for item in ingredients.values()):
                continue
            s.add(Recipe(id=rid, name=name, slot=slot, servings=1, image=image, time=minutes, instructions=instructions))
            s.flush()
            for slug, quantity in items.items():
                item = ingredients[slug]
                grams = quantity * (EGG_GRAMS if slug == 'telur' else 1)
                s.add(RecipeIngredient(recipe_id=rid, ingredient_id=item.id, quantity=quantity, unit=item.unit, grams=grams))
        s.commit()


if __name__ == '__main__':
    seed()
