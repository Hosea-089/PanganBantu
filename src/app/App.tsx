/*
=============================
App
--> Menyusun provider sesi, dapur, dialog, dan perencanaan serta membuka data demo.
=============================
*/

import { SessionContext } from '@/features/auth/session';
import type { User } from '@/features/auth/types';
import type { Plan } from '@/features/planning/types';
import { KitchenProvider } from '@/features/pantry/KitchenProvider';
import { kitchenKey } from '@/features/pantry/kitchen';
import { PlanningProvider } from '@/features/planning/PlanningProvider';
import { defaultForm, defaultPrefs, demoStock, today } from '@/features/planning/model';
import { requestPlan } from '@/features/planning/optimize';
import { isCatalog, installCatalog } from '@/features/planning/catalog';
import { api, getApiToken, SESSION_EXPIRED_EVENT, setApiToken } from '@/shared/api';
import { read, write } from '@/shared/storage/storage';
import { isSession, isUser } from '@/shared/storage/validators';
import { FeedbackProvider, ModalProvider } from '@/shared/ui/FeedbackProvider';
import { Note } from '@/shared/ui/Note';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Router } from './Router';
import { go } from './navigation';

export function App() {
  const [demoUser, setDemoUser] = useState<User | null>(() => {
    if (getApiToken()) return null;
    const stored = read('session', null, isSession);
    return stored?.demo ? stored : null;
  });
  const [remoteUser, setRemoteUser] = useState<User | null>(null);
  const [revision, setRevision] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState('');
  const [sessionSaveFailed, setSessionSaveFailed] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoPlan, setDemoPlan] = useState<Plan | null>(null);
  const user = demoUser ?? remoteUser;

  useEffect(() => {
    let active = true;
    async function initialize() {
      setBooting(true);
      setBootError('');
      try {
        const catalog: unknown = await api('/api/v1/catalog');
        if (!isCatalog(catalog)) throw new Error('Format katalog dari server tidak valid.');
        installCatalog(catalog);
        if (getApiToken()) {
          try {
            const account: unknown = await api('/api/auth/me');
            if (!isUser(account)) throw new Error('Data sesi server tidak valid.');
            if (active) {
              setRemoteUser(account);
              setDemoUser(null);
              write('session', null);
            }
          } catch (error) {
            if (getApiToken()) throw error;
            if (active) setRemoteUser(null);
          }
        }
        if (active) setBooting(false);
      } catch (error) {
        if (active) {
          setBootError(error instanceof Error ? error.message : 'Server belum tersedia.');
          setBooting(false);
        }
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    const expire = () => {
      setRemoteUser(null);
      setSessionExpired(true);
      go('/masuk');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
  }, []);

  const setUser: Dispatch<SetStateAction<User | null>> = (next) => {
    const value = typeof next === 'function' ? next(user) : next;
    if (value) setSessionExpired(false);
    if (value?.demo) {
      try {
        setApiToken(null);
      } catch {
        // Demo remains usable for this page even when session storage is blocked.
      }
      setSessionSaveFailed(!write('session', value));
      setDemoUser(value);
      setRemoteUser(null);
    } else {
      write('session', null);
      setSessionSaveFailed(false);
      setDemoUser(null);
      setRemoteUser(value);
      if (!value) {
        try {
          setApiToken(null);
        } catch {
          // Logout still clears in-memory session when browser storage is unavailable.
        }
      }
    }
  };

  const demo = () => {
    if (demoLoading) return;
    setDemoLoading(true);
    void (async () => {
      let plan = null;
      try {
        const result = await requestPlan(
          { ...defaultForm, start: today() },
          demoStock,
          defaultPrefs,
        );
        plan = result.plan ?? null;
      } catch {
        // The demo still opens; the user can create a plan once the optimizer is reachable.
      }
      const email = 'demo@panganbantu.local';
      write(kitchenKey(email, 'stock'), demoStock);
      write(kitchenKey(email, 'prefs'), defaultPrefs);
      write(kitchenKey(email, 'plan'), plan);
      setDemoPlan(plan);
      write(kitchenKey(email, 'checked'), {});
      setUser({ name: 'Sahabat Pangan', email, demo: true });
      setRevision((value) => value + 1);
      setDemoLoading(false);
      go('/dashboard');
    })();
  };

  if (booting)
    return (
      <p className="loading" role="status">
        Memuat katalog dan sesi…
      </p>
    );
  if (bootError)
    return (
      <main className="public-surface">
        <Note warning>{bootError} Jalankan API dan coba lagi.</Note>
        <button className="btn primary" onClick={() => setAttempt((value) => value + 1)}>
          Coba lagi
        </button>
      </main>
    );

  return (
    <SessionContext value={{ user, setUser, demo }}>
      <FeedbackProvider>
        {sessionExpired && (
          <Note warning>Sesi Anda telah berakhir. Silakan masuk kembali untuk melanjutkan.</Note>
        )}
        {demoLoading && (
          <p className="loading" role="status">
            Menyiapkan rencana demo…
          </p>
        )}
        {sessionSaveFailed && (
          <Note warning>
            Sesi belum dapat disimpan di peramban. Aktifkan penyimpanan agar sesi tersedia setelah
            halaman dimuat ulang.
          </Note>
        )}
        <KitchenProvider key={`${user?.email ?? 'guest'}:${revision}`} demoPlan={demoPlan}>
          <ModalProvider>
            <PlanningProvider>
              <Router />
            </PlanningProvider>
          </ModalProvider>
        </KitchenProvider>
      </FeedbackProvider>
    </SessionContext>
  );
}
