import { splitProps, type JSX } from 'solid-js';

const inputClass =
  'w-full rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2 text-sm text-slate-900 shadow-sm backdrop-blur transition placeholder:text-slate-400 hover:border-slate-300 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-white/20 dark:focus:border-sky-400 dark:focus:bg-white/[0.08]';

const labelClass = 'mb-1.5 block text-xs font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400';

export function Eyebrow(props: { label: string }) {
  return (
    <p class="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-sky-600 dark:text-sky-400">
      <span class="h-px w-6 rounded-full bg-gradient-to-r from-sky-500 to-blue-600" />
      {props.label}
    </p>
  );
}

export function Field(props: { label: string; hint?: string; children: JSX.Element }) {
  return (
    <label class="block">
      <span class={labelClass}>{props.label}</span>
      {props.children}
      {props.hint ? <span class="mt-1 block text-xs text-slate-400 dark:text-slate-500">{props.hint}</span> : null}
    </label>
  );
}

export function TextInput(props: JSX.InputHTMLAttributes<HTMLInputElement>) {
  const [local, rest] = splitProps(props, ['class']);
  return <input {...rest} class={`${inputClass} ${local.class ?? ''}`} />;
}

export function Pill(props: {
  children: JSX.Element;
  tone?: 'sky' | 'slate' | 'green' | 'amber' | 'rose' | 'violet';
  class?: string;
}) {
  const tones: Record<NonNullable<typeof props.tone>, string> = {
    sky: 'bg-sky-500/10 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300',
    slate: 'bg-slate-500/10 text-slate-600 dark:bg-white/[0.07] dark:text-slate-300',
    green: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300',
    amber: 'bg-amber-500/10 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300',
    rose: 'bg-rose-500/10 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300',
    violet: 'bg-violet-500/10 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300',
  };
  return (
    <span class={`badge ${tones[props.tone ?? 'slate']} ${props.class ?? ''}`}>{props.children}</span>
  );
}
