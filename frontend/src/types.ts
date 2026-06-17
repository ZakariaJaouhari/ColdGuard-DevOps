export type FridgeStatus = 'OK' | 'WARNING' | 'CRITICAL' | 'UNKNOWN';
export type AlertSeverity = 'OK' | 'WARNING' | 'CRITICAL' | 'UNKNOWN';
export type AlertStatus = 'ACTIVE' | 'IN_PROGRESS' | 'RESOLVED';

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  assignedFridgeIds?: string[];
}

export interface Refrigerator {
  id: number;
  deviceId: string;
  label: string;
  location: string;
  minTemperature: number;
  maxTemperature: number;
  lastTemperature: number | null;
  lastHumidity: number | null;
  battery: number | null;
  lastSeenAt: string | null;
  status: FridgeStatus;
  latitude: number | null;
  longitude: number | null;
  hospitalPhone: string | null;
  controleurPhone: string | null;
}

export interface Reading {
  id: number;
  deviceId: string;
  temperature: number;
  humidity: number;
  battery: number;
  doorOpen?: boolean;
  recordedAt: string;
}

export interface AlertItem {
  id: number;
  deviceId: string;
  type: string;
  severity: AlertSeverity;
  message: string;
  createdAt: string;
  resolved: boolean;
  status: AlertStatus;
  assignedToId?: number;
  assignedToName?: string;
  assignedAt?: string;
  resolvedById?: number;
  resolvedByName?: string;
  resolvedAt?: string;
  resolutionNote?: string;
}
