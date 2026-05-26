import React from 'react'

export default function Label({ className = '', children, ...props }) {
  return (
    <label className={`text-xs font-medium text-slate-700 ${className}`} {...props}>
      {children}
    </label>
  );
}
