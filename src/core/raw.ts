// The first look at what comes from outside.

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The text, or an empty one for anything else. */
export const text = (v: unknown): string => (typeof v === 'string' ? v : '');
