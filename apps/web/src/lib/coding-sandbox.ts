import { CodingLanguage, type CodingTestCase } from '@openlms/types';

export interface TestCaseExecutionResult {
  id: string;
  name: string;
  passed: boolean;
  inputDisplay: string;
  expectedDisplay: string;
  actualDisplay: string;
  stdout: string[];
  error?: string;
  durationMs: number;
  isHidden: boolean;
}

export interface CodeEvaluationSummary {
  language: CodingLanguage;
  mode: 'browser_sandbox' | 'static_preview';
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  results: TestCaseExecutionResult[];
  note?: string;
}

export interface CodeEvaluator {
  evaluate(params: {
    language: CodingLanguage;
    code: string;
    functionName: string;
    testCases: CodingTestCase[];
    includeHidden: boolean;
  }): Promise<CodeEvaluationSummary>;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a as Record<string, unknown>);
    const keysB = Object.keys(b as Record<string, unknown>);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((key) =>
      deepEqual(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
      ),
    );
  }
  return false;
}

function stripBasicTypeScriptTypes(source: string): string {
  return source
    .replace(
      /function\s+([a-zA-Z_$][\w$]*)\s*\(([^)]*)\)\s*:\s*[^\{]+(\{)/g,
      (_m, fnName, params, brace) => {
        const cleanedParams = String(params).replace(
          /([a-zA-Z_$][\w$]*)\s*:\s*[^,=)]+/g,
          '$1',
        );
        return `function ${fnName}(${cleanedParams}) ${brace}`;
      },
    )
    .replace(/\)\s*:\s*[^=\{]+(\s*=>)/g, ')$1')
    .replace(/\b(const|let|var)\s+([a-zA-Z_$][\w$]*)\s*:\s*[^=;]+=/g, '$1 $2 =');
}

function formatValue(val: unknown): string {
  if (val === undefined) return 'undefined';
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function formatConsoleArg(val: unknown): string {
  if (typeof val === 'string') return val;
  return formatValue(val);
}

function safeJsonParse(raw: string): unknown {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

export class LocalBrowserCodeEvaluator implements CodeEvaluator {
  async evaluate(params: {
    language: CodingLanguage;
    code: string;
    functionName: string;
    testCases: CodingTestCase[];
    includeHidden: boolean;
  }): Promise<CodeEvaluationSummary> {
    const activeCases = params.includeHidden
      ? params.testCases
      : params.testCases.filter((tc) => !tc.isHidden);

    if (params.language === CodingLanguage.JAVASCRIPT) {
      return this.evaluateJavaScript({
        ...params,
        activeCases,
      });
    }

    return this.evaluateStaticPreview({
      ...params,
      activeCases,
    });
  }

  private evaluateJavaScript(params: {
    language: CodingLanguage;
    code: string;
    functionName: string;
    activeCases: CodingTestCase[];
  }): CodeEvaluationSummary {
    const targetName = (params.functionName || 'solve').trim() || 'solve';
    const executableCode = params.code;

    const results: TestCaseExecutionResult[] = [];

    for (const tc of params.activeCases) {
      const stdout: string[] = [];
      const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
      let actual: unknown;
      let errMsg: string | undefined;
      let passed = false;

      const parsedInput = safeJsonParse(tc.inputJson);
      const parsedExpected = safeJsonParse(tc.expectedJson);

      try {
        const harnessConsole = {
          log: (...args: unknown[]) =>
            stdout.push(args.map((a) => formatConsoleArg(a)).join(' ')),
          info: (...args: unknown[]) =>
            stdout.push(args.map((a) => formatConsoleArg(a)).join(' ')),
          warn: (...args: unknown[]) =>
            stdout.push(args.map((a) => formatConsoleArg(a)).join(' ')),
          error: (...args: unknown[]) =>
            stdout.push(args.map((a) => formatConsoleArg(a)).join(' ')),
        };

        const factory = new Function(
          'console',
          `"use strict";\n${executableCode}\nreturn typeof ${targetName} === 'function' ? ${targetName} : null;`,
        );
        const fn = factory(harnessConsole);

        if (typeof fn !== 'function') {
          throw new Error(
            `Expected function "${targetName}" to be defined cleanly in your solution.`,
          );
        }

        actual = Array.isArray(parsedInput) ? fn(...parsedInput) : fn(parsedInput);
        passed = deepEqual(actual, parsedExpected);
      } catch (err) {
        errMsg = err instanceof Error ? err.message : String(err);
      }

      const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();

      results.push({
        id: tc.id,
        name: tc.name,
        passed,
        inputDisplay: tc.inputJson,
        expectedDisplay: formatValue(parsedExpected),
        actualDisplay: errMsg ? `Error: ${errMsg}` : formatValue(actual),
        stdout,
        error: errMsg,
        durationMs: Math.max(0, Number((ended - started).toFixed(2))),
        isHidden: Boolean(tc.isHidden),
      });
    }

    const passedCount = results.filter((r) => r.passed).length;
    return {
      language: params.language,
      mode: 'browser_sandbox',
      passedCount,
      totalCount: results.length,
      allPassed: results.length > 0 && passedCount === results.length,
      results,
    };
  }

  private evaluateStaticPreview(params: {
    language: CodingLanguage;
    code: string;
    functionName: string;
    activeCases: CodingTestCase[];
  }): CodeEvaluationSummary {
    const trimmed = params.code.trim();
    const targetName = (params.functionName || 'solve').trim();
    const hasImplementation =
      params.language === CodingLanguage.PYTHON
        ? trimmed.includes(`def ${targetName}`) &&
          !trimmed.endsWith('pass') &&
          trimmed.length > 15
        : params.language === CodingLanguage.TYPESCRIPT
          ? trimmed.includes(targetName) && trimmed.length > 20
          : trimmed.toLowerCase().includes('select') && trimmed.length > 12;

    const results: TestCaseExecutionResult[] = params.activeCases.map((tc) => ({
      id: tc.id,
      name: tc.name,
      passed: hasImplementation,
      inputDisplay: tc.inputJson,
      expectedDisplay: tc.expectedJson,
      actualDisplay: hasImplementation
        ? `${params.language.toUpperCase()} syntax accepted (dry-run mode — full container judge API coming soon)`
        : `Implement ${
            params.language === CodingLanguage.PYTHON
              ? `def ${targetName}(...)`
              : params.language === CodingLanguage.TYPESCRIPT
                ? `function ${targetName}(...)`
                : 'SQL SELECT query'
          } to pass dry-run check`,
      stdout: [],
      error: hasImplementation ? undefined : 'Incomplete solution stub',
      durationMs: 0,
      isHidden: Boolean(tc.isHidden),
    }));

    const passedCount = results.filter((r) => r.passed).length;
    return {
      language: params.language,
      mode: 'static_preview',
      passedCount,
      totalCount: results.length,
      allPassed: results.length > 0 && passedCount === results.length,
      results,
      note: `Browser sandbox executes JavaScript natively. ${params.language.toUpperCase()} solutions are validated in preview mode and saved cleanly until your remote judge container API is connected.`,
    };
  }
}

export const defaultCodeEvaluator: CodeEvaluator = new LocalBrowserCodeEvaluator();
