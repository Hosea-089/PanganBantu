"""Separate meat from other animal products so diet rules come from data.

`animal` now means any animal-derived ingredient (excluded for Vegan).
`meat` marks meat, poultry and fish (excluded for Vegetarian, which allows eggs and dairy).
"""

from alembic import op
import sqlalchemy as sa

revision = '0003_diet_flags'
down_revision = '0002_catalog_identifiers'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('ingredients') as batch:
        batch.add_column(sa.Column('meat', sa.Boolean, nullable=False, server_default=sa.false()))
    op.execute(sa.text("UPDATE ingredients SET animal = :yes WHERE slug = 'telur'").bindparams(yes=True))


def downgrade():
    op.execute(sa.text("UPDATE ingredients SET animal = :no WHERE slug = 'telur'").bindparams(no=False))
    with op.batch_alter_table('ingredients') as batch:
        batch.drop_column('meat')
