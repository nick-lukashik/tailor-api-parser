/**
 * One key per spelling family: `React.js`, `react` and `ReactJS` differ only in
 * case and punctuation, so they share a key. `+` and `#` stay (`C++`, `C#`).
 */
export const skillKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9+#]/g, '')
