export interface FigmaStatus {
  connected: boolean;
  accountHandle?: string;
  /** False when the server has no encryption key; older servers omit it (treated as true). */
  available: boolean;
}

export function normalizeFigmaStatus(raw: { connected: boolean; accountHandle?: string; available?: boolean }): FigmaStatus {
  const available = raw.available !== false;
  return { connected: available && raw.connected, accountHandle: raw.accountHandle, available };
}
