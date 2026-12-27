import { normalizePhoneNumber } from './parsers';
import { formatRecipientName, type DeliveryFormData } from './templateFormatter';

export interface DispatchRecord extends DeliveryFormData {
  id: string;
  createdAt: string;
  formattedMessage: string;
}

const STORAGE_KEY = 'kirimnota_dispatch_history_v1';
const MAX_RECORDS = 200;

let hadLoadParseError = false;

function normalizeRecord(item: unknown, index: number): DispatchRecord | null {
  if (!item || typeof item !== 'object') return null;
  const raw = item as Partial<DispatchRecord>;
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : `legacy-${Date.now()}-${index}`,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    nama: typeof raw.nama === 'string' ? raw.nama : '',
    nomer: typeof raw.nomer === 'string' ? raw.nomer : '',
    alamat: typeof raw.alamat === 'string' ? raw.alamat : '',
    catatanKhusus: typeof raw.catatanKhusus === 'string' ? raw.catatanKhusus : '',
    nominal: typeof raw.nominal === 'number' && Number.isFinite(raw.nominal) ? raw.nominal : 0,
    dp: typeof raw.dp === 'number' && Number.isFinite(raw.dp) ? raw.dp : 0,
    isLunas: Boolean(raw.isLunas),
    formattedMessage: typeof raw.formattedMessage === 'string' ? raw.formattedMessage : '',
  };
}

export function upsertDispatchHistory(
  records: DispatchRecord[],
  data: DeliveryFormData,
  formattedMessage: string,
  editingRecordId: string | null = null
): DispatchRecord[] {
  const normalizedData: DeliveryFormData = {
    ...data,
    nama: formatRecipientName(data.nama),
  };
  const nowIso = new Date().toISOString();

  // 1. If editing a record loaded from history, replace that exact record in place.
  if (editingRecordId) {
    const existingIndex = records.findIndex((item) => item.id === editingRecordId);
    if (existingIndex >= 0) {
      const updatedRecord: DispatchRecord = {
        ...records[existingIndex],
        ...normalizedData,
        createdAt: nowIso,
        formattedMessage,
      };
      return [
        updatedRecord,
        ...records.slice(0, existingIndex),
        ...records.slice(existingIndex + 1),
      ];
    }
  }

  // 2. For new saves, deduplicate only when BOTH recipient name and phone number match.
  // Same name with a different phone number is treated as a different recipient and kept separate.
  const incomingName = formatRecipientName(normalizedData.nama);
  const incomingPhone = normalizePhoneNumber(normalizedData.nomer);
  if (incomingName && incomingPhone) {
    const duplicateIndex = records.findIndex(
      (item) =>
        formatRecipientName(item.nama) === incomingName &&
        normalizePhoneNumber(item.nomer) === incomingPhone
    );
    if (duplicateIndex >= 0) {
      const updatedRecord: DispatchRecord = {
        ...records[duplicateIndex],
        ...normalizedData,
        createdAt: nowIso,
        formattedMessage,
      };
      return [
        updatedRecord,
        ...records.slice(0, duplicateIndex),
        ...records.slice(duplicateIndex + 1),
      ];
    }
  }

  const newRecord: DispatchRecord = {
    ...normalizedData,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: nowIso,
    formattedMessage,
  };
  return [newRecord, ...records];
}

export function loadDispatchHistory(): DispatchRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      hadLoadParseError = false;
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      hadLoadParseError = true;
      return [];
    }
    hadLoadParseError = false;
    return parsed
      .map((item, idx) => normalizeRecord(item, idx))
      .filter((item): item is DispatchRecord => item !== null);
  } catch {
    hadLoadParseError = true;
    return [];
  }
}

export function saveDispatchHistory(records: DispatchRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    // Do not wipe unreadable existing records with an empty array on startup.
    if (hadLoadParseError && records.length === 0) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records.slice(0, MAX_RECORDS)));
    hadLoadParseError = false;
  } catch {
    // Ignore quota or storage restriction errors
  }
}
