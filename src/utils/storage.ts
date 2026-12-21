import type { DeliveryFormData } from './templateFormatter';

export interface DispatchRecord extends DeliveryFormData {
  id: string;
  createdAt: string;
  formattedMessage: string;
}

const STORAGE_KEY = 'kirimnota_dispatch_history_v1';

export function loadDispatchHistory(): DispatchRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDispatchHistory(records: DispatchRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records.slice(0, 50)));
  } catch {
    // Ignore quota or storage restriction errors
  }
}
