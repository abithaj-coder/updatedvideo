import React from 'react'

export default function Textarea({ className = '', ...props }) {
  return (
    <textarea
      className={`w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300 ${className}`}
      {...props}
    />
  );
}
