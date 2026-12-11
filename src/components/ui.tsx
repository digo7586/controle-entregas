import type { ReactNode } from 'react';
import { PLATFORM_LABEL, type Platform } from '../types';

/** Ícones SVG inline estilo Lucide (stroke currentColor). */
export function SvgIcon({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

export const ChevronIcon = () => (
  <SvgIcon size={20}><path d="m6 9 6 6 6-6" /></SvgIcon>
);
export const PencilIcon = () => (
  <SvgIcon size={16}><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></SvgIcon>
);
export const TrashIcon = () => (
  <SvgIcon size={16}><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></SvgIcon>
);
export const FuelIcon = () => (
  <SvgIcon size={20}><path d="M3 22h12M4 9h10M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" /><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.8a2 2 0 0 0-.6-1.4L18 5" /></SvgIcon>
);

/** Selo quadrado arredondado da transportadora (como no app antigo). */
export function PlatformSeal({ platform }: { platform: Platform }) {
  return <span className={`seal platform-${platform}`}>{PLATFORM_LABEL[platform]}</span>;
}

/** Caixinha de detalhe (rótulo maiúsculo + valor), grade 2 colunas do app antigo. */
export function DetailBox({ label, children, strong }: {
  label: string; children: ReactNode; strong?: boolean;
}) {
  return (
    <div className="detail-box">
      <span className="detail-label">{label}</span>
      <span className={strong ? 'detail-value strong' : 'detail-value'}>{children}</span>
    </div>
  );
}

export function DetailGrid({ children }: { children: ReactNode }) {
  return <div className="detail-grid">{children}</div>;
}

/**
 * Card compacto clicável (accordion) estilo app antigo:
 * linha fechada enxuta + detalhes que abrem com animação suave.
 */
export function AccCard({ open, onToggle, head, children }: {
  open: boolean;
  onToggle: () => void;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className={`card acc-card${open ? ' open' : ''}`}>
      <button type="button" className="acc-head" onClick={onToggle} aria-expanded={open}>
        {head}
        <span className="acc-chev" aria-hidden><ChevronIcon /></span>
      </button>
      <div className="acc-body" aria-hidden={!open}>
        <div className="acc-body-inner">{children}</div>
      </div>
    </li>
  );
}

/** 3 cards-resumo compactos lado a lado (TOTAL / PACOTES / BÔNUS do antigo). */
export function MiniStats({ items }: { items: { label: string; value: string }[] }) {
  return (
    <div className="grid summary-3">
      {items.map((i) => (
        <div key={i.label} className="card mini-stat">
          <span className="mini-label">{i.label}</span>
          <strong className="mini-value">{i.value}</strong>
        </div>
      ))}
    </div>
  );
}
