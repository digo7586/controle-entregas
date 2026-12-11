import type { DeliveryRecord, FuelFill, PaymentMarks, Settings } from '../types';
import type { DeliveryRepository } from './repository';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const TIMEOUT_MS = 90_000; // Render/Railway grátis dormem: 1ª chamada pode demorar

/** Avisa a UI que a chamada está demorando (servidor acordando). */
export type SlowListener = (slow: boolean) => void;
const slowListeners = new Set<SlowListener>();
export function onApiSlow(listener: SlowListener | null): void {
  if (listener) slowListeners.add(listener);
  else slowListeners.clear();
}
const notifySlow = (slow: boolean) => slowListeners.forEach((l) => l(slow));

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const slowTimer = setTimeout(() => notifySlow(true), 4000);
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  // Cache-bust nos GETs: service worker antigo (v1) cacheava respostas da
  // API e servia lista vazia depois de importar. URL nova = cache miss.
  const method = (init.method || 'GET').toUpperCase();
  const url = method === 'GET' ? `${path}${path.includes('?') ? '&' : '?'}_=${Date.now()}` : path;
  try {
    const res = await fetch(url, {
      ...init,
      cache: 'no-store',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
      signal: controller.signal,
    });
    if (res.status === 401) {
      window.dispatchEvent(new CustomEvent('ce:unauthorized'));
      throw new ApiError('Sessão expirada. Faça login de novo.', 401);
    }
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ApiError(data?.error || `Erro ${res.status} ao falar com o servidor.`, res.status);
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('O servidor demorou demais para responder. Tente de novo.', 0);
    }
    throw new ApiError('Sem conexão com o servidor. Confira a internet e tente de novo.', 0);
  } finally {
    clearTimeout(slowTimer);
    clearTimeout(timeout);
    notifySlow(false);
  }
}

export interface SessionUser {
  id: number;
  email: string;
  nome: string | null;
}

export async function fetchSession(): Promise<SessionUser | null> {
  try {
    const { user } = await api<{ user: SessionUser }>('/api/auth/me');
    return user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export async function loginWithGoogle(credential: string): Promise<SessionUser> {
  const { user } = await api<{ user: SessionUser }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
  return user;
}

export async function logout(): Promise<void> {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
}

/** Implementação nuvem: API REST no mesmo domínio (cookie de sessão httpOnly). */
export class ApiRepository implements DeliveryRepository {
  listRecords(): Promise<DeliveryRecord[]> {
    return api('/api/records');
  }
  createRecord(record: DeliveryRecord): Promise<DeliveryRecord> {
    return api('/api/records', { method: 'POST', body: JSON.stringify(record) });
  }
  updateRecord(record: DeliveryRecord): Promise<DeliveryRecord> {
    return api(`/api/records/${encodeURIComponent(record.id)}`, {
      method: 'PUT',
      body: JSON.stringify(record),
    });
  }
  async deleteRecord(id: string): Promise<void> {
    await api(`/api/records/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  importRecords(records: DeliveryRecord[]): Promise<{ imported: number }> {
    return api('/api/records/import', { method: 'POST', body: JSON.stringify({ records }) });
  }
  getSettings(): Promise<Settings> {
    return api('/api/settings');
  }
  saveSettings(settings: Settings): Promise<Settings> {
    return api('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
  }
  getPaymentMarks(): Promise<PaymentMarks> {
    return api('/api/payment-marks');
  }
  setPaymentPaid(key: string, paid: boolean): Promise<PaymentMarks> {
    return api('/api/payment-marks', { method: 'PUT', body: JSON.stringify({ key, paid }) });
  }
  listFuelFills(): Promise<FuelFill[]> {
    return api('/api/fuel-fills');
  }
  createFuelFill(fill: FuelFill): Promise<FuelFill> {
    return api('/api/fuel-fills', { method: 'POST', body: JSON.stringify(fill) });
  }
  updateFuelFill(fill: FuelFill): Promise<FuelFill> {
    return api(`/api/fuel-fills/${encodeURIComponent(fill.id)}`, {
      method: 'PUT',
      body: JSON.stringify(fill),
    });
  }
  async deleteFuelFill(id: string): Promise<void> {
    await api(`/api/fuel-fills/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  importFuelFills(fuelFills: FuelFill[]): Promise<{ imported: number }> {
    return api('/api/fuel-fills/import', { method: 'POST', body: JSON.stringify({ fuelFills }) });
  }
}
