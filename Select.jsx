import React from 'react'

export default function Select({ className = '', value, onChange, children, ...props }) {
  return (
    <select
      className={`w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300 ${className}`}
      value={value}
      onChange={onChange}
      {...props}
    >
      {children}
    </select>
  );
}
