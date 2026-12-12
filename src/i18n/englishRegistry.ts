/**
 * English text by key, filled as modules load: `en.ts` registers the core messages, and
 * each area in `messages/en` registers itself when imported. A module that uses an area's
 * keys imports that area (`englishAreas.test.ts` checks), so an area's English ships in
 * the same chunk as the code that shows it, not in the startup bundle.
 */
const registry: Record<string, string> = {};

export const englishMessages: Readonly<Record<string, string>> = registry;

export function registerEnglish(messages: Readonly<Record<string, string>>): void {
    Object.assign(registry, messages);
}
