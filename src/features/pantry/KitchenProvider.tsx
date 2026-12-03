/*
=============================
KitchenProvider
--> Menyimpan dapur demo lokal dan dapur akun di backend per pengguna.
=============================
*/

import { useSession } from '@/features/auth/session';
import { api } from '@/shared/api';
import { defaultPrefs, demoStock } from '@/features/planning/model';
import type { Plan, Preferences, ShoppingChecks, Stock } from '@/features/planning/types';
import { useSaved } from '@/shared/storage/useSaved';
import {
  isChecks,
  isPrefs,
  isSavedPlan,
  isStock,
  sanitizeChecks,
  sanitizePlan,
  sanitizePrefs,
  sanitizeStock,
} from '@/shared/storage/validators';
import { isRecord } from '@/shared/typeguards';
import { Note } from '@/shared/ui/Note';
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { KitchenContext, kitchenKey } from './kitchen';

interface KitchenData {
  stock: Stock;
  prefs: Preferences;
  plan: Plan | null;
  checked: ShoppingChecks;
}

const emptyKitchen = (): KitchenData => ({
  stock: {},
  prefs: defaultPrefs,
  plan: null,
  checked: {},
});

function isKitchenData(value: unknown): value is KitchenData {
  return (
    isRecord(value) &&
    isStock(value.stock) &&
    isPrefs(value.prefs) &&
    isSavedPlan(value.plan) &&
    isChecks(value.checked)
  );
}

/** Repair kitchen data that refers to catalog entries which no longer exist. */
function sanitizeKitchen(value: unknown): KitchenData | null {
  if (!isRecord(value)) return null;
  return {
    stock: sanitizeStock(value.stock),
    prefs: sanitizePrefs(value.prefs),
    plan: sanitizePlan(value.plan),
    checked: sanitizeChecks(value.checked),
  };
}

function LocalKitchenProvider({
  user,
  demoPlan,
  children,
}: {
  user: { email: string; demo?: boolean } | null;
  demoPlan: Plan | null;
  children: ReactNode;
}) {
  const key = (name: string) => kitchenKey(user?.email ?? 'guest', name);
  const stock = useSaved<Stock>(key('stock'), user?.demo ? demoStock : {}, isStock);
  const prefs = useSaved(key('prefs'), defaultPrefs, isPrefs);
  // When browser storage is blocked, the freshly optimized demo plan still shows from memory.
  const plan = useSaved<Plan | null>(key('plan'), user?.demo ? demoPlan : null, isSavedPlan);
  const checked = useSaved<ShoppingChecks>(key('checked'), {}, isChecks);
  const failed = stock.saveFailed || prefs.saveFailed || plan.saveFailed || checked.saveFailed;
  return (
    <KitchenContext
      value={{
        stock: stock.value,
        setStock: stock.setValue,
        prefs: prefs.value,
        setPrefs: prefs.setValue,
        plan: plan.value,
        setPlan: plan.setValue,
        checked: checked.value,
        setChecked: checked.setValue,
      }}
    >
      {failed && (
        <Note warning>
          Perubahan demo belum tersimpan di peramban. Data masih tersedia selama halaman ini
          terbuka. Periksa izin atau ruang penyimpanan sebelum memuat ulang.
        </Note>
      )}
      {children}
    </KitchenContext>
  );
}

function RemoteKitchenProvider({ children }: { children: ReactNode }) {
  // revision 0 = data as loaded from the server; every local change bumps it and triggers a save.
  const [state, setState] = useState({ kitchen: emptyKitchen(), revision: 0 });
  const kitchen = state.kitchen;
  const writes = useRef(Promise.resolve());
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saveFailed, setSaveFailed] = useState(false);
  const [repaired, setRepaired] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    async function load() {
      setStatus('loading');
      try {
        const value: unknown = await api('/api/v1/me/kitchen');
        const kitchen = isKitchenData(value) ? value : sanitizeKitchen(value);
        if (!kitchen) throw new Error('Data dapur dari server tidak valid.');
        if (active) {
          // revision 1 saves the repaired data back so the server stops returning stale entries.
          const stale = kitchen !== value;
          setState({ kitchen, revision: stale ? 1 : 0 });
          setRepaired(stale);
          setStatus('ready');
        }
      } catch {
        if (active) setStatus('error');
      }
    }
    void load();
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (state.revision === 0) return;
    const value = state.kitchen;
    writes.current = writes.current
      .catch(() => undefined)
      .then(() => api('/api/v1/me/kitchen', { method: 'PUT', body: value }))
      .then(() => {
        if (mounted.current) setSaveFailed(false);
      })
      .catch(() => {
        if (mounted.current) setSaveFailed(true);
      });
  }, [state]);

  const update =
    <K extends keyof KitchenData>(field: K): Dispatch<SetStateAction<KitchenData[K]>> =>
    (next) =>
      setState((previous) => {
        const value =
          typeof next === 'function'
            ? (next as (value: KitchenData[K]) => KitchenData[K])(previous.kitchen[field])
            : next;
        return {
          kitchen: { ...previous.kitchen, [field]: value },
          revision: previous.revision + 1,
        };
      });

  if (status === 'loading')
    return (
      <p className="loading" role="status">
        Memuat dapur akun…
      </p>
    );
  if (status === 'error')
    return (
      <Note warning>
        Data dapur belum dapat dimuat. Periksa koneksi backend lalu{' '}
        <button className="text-link" onClick={() => setAttempt((value) => value + 1)}>
          coba lagi
        </button>
        .
      </Note>
    );

  return (
    <KitchenContext
      value={{
        stock: kitchen.stock,
        setStock: update('stock'),
        prefs: kitchen.prefs,
        setPrefs: update('prefs'),
        plan: kitchen.plan,
        setPlan: update('plan'),
        checked: kitchen.checked,
        setChecked: update('checked'),
      }}
    >
      {repaired && (
        <Note warning>
          Katalog bahan atau resep berubah. Data dapur yang tidak lagi tersedia telah dihapus; buat
          rencana baru bila rencana sebelumnya tidak tampil.
        </Note>
      )}
      {saveFailed && (
        <Note warning>
          Perubahan dapur belum tersimpan di server. Coba ubah kembali setelah koneksi pulih.
        </Note>
      )}
      {children}
    </KitchenContext>
  );
}

export function KitchenProvider({
  children,
  demoPlan = null,
}: {
  children: ReactNode;
  demoPlan?: Plan | null;
}) {
  const { user } = useSession();
  return user && !user.demo ? (
    <RemoteKitchenProvider key={user.email}>{children}</RemoteKitchenProvider>
  ) : (
    <LocalKitchenProvider user={user} demoPlan={demoPlan} key={user?.email ?? 'guest'}>
      {children}
    </LocalKitchenProvider>
  );
}
