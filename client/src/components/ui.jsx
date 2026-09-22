import React from 'react';

export const getDaysUntil = (expiry) => {
  if (!expiry) return null;
  return Math.ceil((new Date(expiry) - new Date()) / (1000 * 60 * 60 * 24));
};

export const getExpiryMeta = (expiry) => {
  const days = getDaysUntil(expiry);

  if (days == null) {
    return {
      days: null,
      label: 'No date',
      tone: 'bg-slate-100 text-slate-500 border-slate-200',
      short: 'No expiry'
    };
  }

  if (days < 0) {
    return {
      days,
      label: 'Overdue',
      tone: 'bg-rose-50 text-rose-700 border-rose-200',
      short: `${Math.abs(days)}d late`
    };
  }

  if (days <= 2) {
    return {
      days,
      label: 'Urgent',
      tone: 'bg-rose-50 text-rose-700 border-rose-200',
      short: `${days}d left`
    };
  }

  if (days <= 5) {
    return {
      days,
      label: 'Soon',
      tone: 'bg-amber-50 text-amber-700 border-amber-200',
      short: `${days}d left`
    };
  }

  return {
    days,
    label: 'Fresh',
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    short: `${days}d left`
  };
};

export const formatMissingIngredients = (items = []) =>
  items
    .slice(0, 3)
    .map((item) => (typeof item === 'string' ? item : item.ingredient || item.food_item_name || item.name))
    .filter(Boolean)
    .join(', ');

export const StatusBadge = ({ expiry }) => {
  const meta = getExpiryMeta(expiry);
  return (
    <span className={`px-2.5 py-1 text-[10px] font-black uppercase rounded-full border ${meta.tone}`}>
      {meta.label}
    </span>
  );
};

export const SidebarItem = ({ icon: IconComp, label, active, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl transition-all ${
      active
        ? 'bg-teal-600 text-white shadow-lg shadow-teal-100'
        : 'text-slate-400 hover:bg-slate-50 hover:text-slate-900'
    }`}
  >
    <IconComp size={20} />
    <span className="font-bold text-sm tracking-tight">{label}</span>
  </button>
);

export const BottomNavItem = ({ icon: IconComp, label, active, onClick }) => (
  <button
    onClick={onClick}
    aria-label={label}
    aria-current={active ? 'page' : undefined}
    className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 transition-all ${
      active ? 'bg-teal-600 text-white shadow-lg shadow-teal-950/10' : 'text-slate-500'
    }`}
  >
    <IconComp size={20} />
    <span className="max-w-full truncate text-[9px] font-black uppercase tracking-[0.06em]">{label}</span>
  </button>
);

export const Surface = ({ children, className = '', tone = 'default' }) => (
  <section className={`${tone === 'soft' ? 'workspace-panel-soft' : 'workspace-panel'} ${className}`}>
    {children}
  </section>
);
