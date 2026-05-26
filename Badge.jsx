import React from 'react'

export default function Badge({ className = '', children }) {
  return (
    <span className={`inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 ${className}`}>{children}</span>
  );
}
