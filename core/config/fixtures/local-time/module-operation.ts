// The acceptance criterion of KO-023: a module that writes a date with the server's locale fails CI.
export function summary(): string {
  return `Generated on ${new Date().toLocaleString()}`;
}
