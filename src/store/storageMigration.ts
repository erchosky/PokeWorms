/**
 * Versioned localStorage loader & migrator so schema updates never wipe user data.
 */
export interface VersionedEnvelope<T> {
  schemaVersion: number;
  data: T;
}

export function loadWithMigration<T>(params: {
  key: string;
  legacyKeys?: readonly string[];
  currentVersion: number;
  defaultValue: T;
  migrate: (raw: unknown, fromVersion: number) => T;
}): T {
  const { key, legacyKeys = [], currentVersion, defaultValue, migrate } = params;
  try {
    // Browser privacy policies can throw even when reading the storage property.
    if (typeof localStorage === 'undefined') return defaultValue;
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VersionedEnvelope<unknown>> | Record<string, unknown>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        'schemaVersion' in parsed &&
        'data' in parsed &&
        typeof parsed.schemaVersion === 'number'
      ) {
        if (parsed.schemaVersion === currentVersion) {
          // Always run through migrate/validator even on current schemaVersion so corrupted fields are sanitized
          return migrate(parsed.data, currentVersion);
        }
        const migrated = migrate(parsed.data, parsed.schemaVersion);
        saveVersioned(key, currentVersion, migrated);
        return migrated;
      }
      const migrated = migrate(parsed, 1);
      saveVersioned(key, currentVersion, migrated);
      return migrated;
    }

    for (const legacyKey of legacyKeys) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        const migrated = migrate(parsed, 1);
        saveVersioned(key, currentVersion, migrated);
        return migrated;
      }
    }
  } catch {
    // Corrupt JSON falls back cleanly to defaults
  }

  return defaultValue;
}

export function saveVersioned<T>(key: string, schemaVersion: number, data: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const envelope: VersionedEnvelope<T> = { schemaVersion, data };
    localStorage.setItem(key, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota errors
  }
}
