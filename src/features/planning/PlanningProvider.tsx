/*
=============================
PlanningProvider
--> State draf lintas halaman, pengiriman perhitungan ke worker, dan penyimpanan hasil.
=============================
*/

import { go } from '@/app/navigation';
import { useKitchen } from '@/features/pantry/kitchen';
import { isPlanForm } from '@/shared/storage/validators';
import { Dialog } from '@/shared/ui/Dialog';
import { useFeedback } from '@/shared/ui/feedback';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { defaultForm, today } from './model';
import { requestPlan } from './optimize';
import { PlanningContext } from './planning';
import type { GenerationResult, Plan, PlanForm } from './types';

export function PlanningProvider({ children }: { children: ReactNode }) {
  const { plan, setPlan, setChecked, stock, prefs } = useKitchen();
  const { notify } = useFeedback();
  const [form, setForm] = useState<PlanForm>({ ...defaultForm, start: today() });
  const [step, setStep] = useState(1);
  const [failure, setFailure] = useState<GenerationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const startPlan = () => {
    setFailure(null);
    setStep(1);
    // Reuse the previous plan's settings, but a new plan always starts today.
    setForm(
      plan
        ? {
            mode: plan.mode,
            people: plan.people,
            days: plan.days,
            start: today(),
            budget: plan.budget,
            ...(plan.group ? { group: plan.group } : {}),
          }
        : { ...defaultForm, start: today() },
    );
    go('/buat-rencana');
  };
  const savePlan = (value: Plan) => {
    setPlan(value);
    setChecked({});
    setFailure(null);
    go('/rencana');
    notify(
      value.alternative
        ? 'Alternatif ditampilkan. Estimasinya masih melebihi anggaran.'
        : 'Rencana makan berhasil dibuat. Selamat memasak!',
    );
  };
  const createPlan = () => {
    if (pending.current) return;
    if (!isPlanForm(form)) {
      notify('Periksa tanggal, anggaran, durasi 1–7 hari, dan jumlah peserta 1–100.');
      return;
    }
    pending.current = true;
    setBusy(true);
    requestPlan(form, stock, prefs)
      .then((result) => {
        if (!mounted.current) return;
        if (result.error || !result.feasible) {
          setFailure(result);
          go('/hasil');
        } else savePlan(result.plan);
      })
      .catch((error: unknown) => {
        if (mounted.current)
          notify(
            error instanceof Error && error.message
              ? `Rencana belum dapat dihitung: ${error.message}`
              : 'Rencana belum dapat dihitung. Silakan coba lagi.',
          );
      })
      .finally(() => {
        pending.current = false;
        if (mounted.current) setBusy(false);
      });
  };
  return (
    <PlanningContext
      value={{ form, setForm, step, setStep, failure, busy, startPlan, createPlan, savePlan }}
    >
      {children}
      {busy && (
        <div className="workspace-surface allianz-surface modal-surface">
          <Dialog title="Sedang merencanakan menu" dismissible={false}>
            <div className="loading" role="status">
              <div className="spinner" />
              <h2>Menu hemat sedang disiapkan…</h2>
              <p>Menghitung stok, porsi, anggaran, dan preferensi Anda.</p>
            </div>
          </Dialog>
        </div>
      )}
    </PlanningContext>
  );
}
