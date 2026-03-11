const defaultPatterns = [
  /\b\d{17}[\dXx]\b/g,
  /\b1[3-9]\d{9}\b/g,
  /\b\d{12,19}\b/g
];

export class LogRedactor {
  private patterns: RegExp[];
  private enabled: boolean;

  constructor(enabled: boolean, customPatterns: string[]) {
    this.enabled = enabled;
    this.patterns = [...defaultPatterns, ...customPatterns.map((pattern) => new RegExp(pattern, "g"))];
  }

  update(enabled: boolean, customPatterns: string[]) {
    this.enabled = enabled;
    this.patterns = [...defaultPatterns, ...customPatterns.map((pattern) => new RegExp(pattern, "g"))];
  }

  redact(input: string) {
    if (!this.enabled) {
      return input;
    }
    return this.patterns.reduce((current, regex) => current.replace(regex, "[REDACTED]"), input);
  }
}

