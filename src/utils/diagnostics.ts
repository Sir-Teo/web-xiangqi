/** Development-only console output; production builds stay quiet. */
export function logDiagnosticWarning(message: string, ...details: unknown[]) {
  if (import.meta.env.DEV) {
    console.warn(message, ...details);
  }
}

export function logDiagnosticError(message: string, ...details: unknown[]) {
  if (import.meta.env.DEV) {
    console.error(message, ...details);
  }
}
