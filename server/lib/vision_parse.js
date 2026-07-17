/**
 * Pure helpers for cleaning and parsing JSON returned by the vision model.
 * Kept dependency-free so they can be unit-tested without an API key.
 */

/** Strip markdown code fences (```json ... ```) and trim whitespace. */
export function cleanModelJson(raw) {
  return String(raw || '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
}

/**
 * Clean and JSON.parse a model response.
 * Returns `fallback` (default null) when the text is not valid JSON.
 */
export function parseModelJson(raw, fallback = null) {
  try {
    return JSON.parse(cleanModelJson(raw));
  } catch {
    return fallback;
  }
}
