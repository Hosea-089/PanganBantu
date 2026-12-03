/*
=============================
SourceNote
--> Sumber data harga dan gizi dari katalog serta batas estimasi.
=============================
*/

import { ingredients } from '@/features/planning/catalog';

const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export function SourceNote() {
  const sources = Object.values(ingredients).flatMap((i) => (i.priceSource ? [i.priceSource] : []));
  const updated = sources
    .map((s) => s.updatedAt)
    .sort()
    .at(-1);
  const from = sources.map((s) => s.observedFrom).sort()[0];
  const to = sources
    .map((s) => s.observedTo)
    .sort()
    .at(-1);
  const regions = [...new Set(sources.map((s) => s.region))].join(', ');
  return (
    <p className="source-note">
      Harga referensi BPS{' '}
      {from && to ? `${from.slice(0, 4)}–${to.slice(0, 4)}`.replace(/^(\d{4})–\1$/, '$1') : ''}
      {regions ? `, ${regions}` : ''}
      {updated ? ` · diperbarui ${longDate(updated)}` : ''}; gizi bahan dari TKPI 2020. Harga adalah
      estimasi agregat per jumlah bahan, dapat berbeda menurut daerah, musim, dan ukuran kemasan,
      serta belum termasuk minyak, bumbu dapur, gas, air, dan listrik. Foto merupakan ilustrasi
      penyajian.
    </p>
  );
}
