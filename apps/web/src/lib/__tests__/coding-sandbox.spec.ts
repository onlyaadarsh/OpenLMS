import { describe, expect, it } from 'vitest';
import { CodingLanguage, type CodingTestCase } from '@openlms/types';
import { LocalBrowserCodeEvaluator } from '../coding-sandbox';

describe('LocalBrowserCodeEvaluator (Coding Challenge Sandbox)', () => {
  const evaluator = new LocalBrowserCodeEvaluator();
  const sampleCases: CodingTestCase[] = [
    {
      id: 'tc-1',
      name: 'Two positive numbers',
      inputJson: '[100, 25]',
      expectedJson: '20',
      isHidden: false,
    },
    {
      id: 'tc-2',
      name: 'Hidden break-even edge case',
      inputJson: '[50, 50]',
      expectedJson: '0',
      isHidden: true,
    },
  ];

  it('executes JavaScript solution, captures stdout, and respects includeHidden flag', async () => {
    const code = `function calculateMargin(price, cost) {
      console.log('computing', price, cost);
      return ((price - cost) / price) * 100;
    }`;

    const sampleOnly = await evaluator.evaluate({
      language: CodingLanguage.JAVASCRIPT,
      code,
      functionName: 'calculateMargin',
      testCases: sampleCases,
      includeHidden: false,
    });
    expect(sampleOnly.totalCount).toBe(1);
    expect(sampleOnly.allPassed).toBe(false); // (100-25)/100*100 === 75

    const marginCode = `function calculateMargin(price, cost) {
      console.log('price=', price);
      return Number((((price - cost) / (price + cost)) * 100).toFixed(0));
    }`;
    const fullRun = await evaluator.evaluate({
      language: CodingLanguage.JAVASCRIPT,
      code: marginCode,
      functionName: 'calculateMargin',
      testCases: [
        {
          id: 'tc-a',
          name: 'Margin check',
          inputJson: '[100, 25]',
          expectedJson: '60',
          isHidden: false,
        },
        {
          id: 'tc-b',
          name: 'Zero margin hidden',
          inputJson: '[50, 50]',
          expectedJson: '0',
          isHidden: true,
        },
      ],
      includeHidden: true,
    });
    expect(fullRun.mode).toBe('browser_sandbox');
    expect(fullRun.allPassed).toBe(true);
    expect(fullRun.passedCount).toBe(2);
    expect(fullRun.results[0].stdout[0]).toContain('price= 100');
  });

  it('evaluates runtime errors in JS and validates non-JS languages in static_preview mode', async () => {
    const tsPreview = await evaluator.evaluate({
      language: CodingLanguage.TYPESCRIPT,
      code: `function sum(a: number, b: number): number { return a + b; }`,
      functionName: 'sum',
      testCases: [
        {
          id: 't1',
          name: 'Sum',
          inputJson: '[4, 6]',
          expectedJson: '10',
          isHidden: false,
        },
      ],
      includeHidden: true,
    });
    expect(tsPreview.mode).toBe('static_preview');
    expect(tsPreview.allPassed).toBe(true);

    const errRes = await evaluator.evaluate({
      language: CodingLanguage.JAVASCRIPT,
      code: `function wrongName() { return 1; }`,
      functionName: 'solve',
      testCases: sampleCases,
      includeHidden: false,
    });
    expect(errRes.mode).toBe('browser_sandbox');
    expect(errRes.allPassed).toBe(false);
    expect(errRes.results[0].error).toContain('solve');
  });

  it('validates Python stubs in static_preview mode until remote judge API is connected', async () => {
    const pyIncomplete = await evaluator.evaluate({
      language: CodingLanguage.PYTHON,
      code: `def solve(a, b):\n  pass`,
      functionName: 'solve',
      testCases: sampleCases,
      includeHidden: true,
    });
    expect(pyIncomplete.mode).toBe('static_preview');
    expect(pyIncomplete.allPassed).toBe(false);

    const pyComplete = await evaluator.evaluate({
      language: CodingLanguage.PYTHON,
      code: `def solve(a, b):\n  return a - b`,
      functionName: 'solve',
      testCases: sampleCases,
      includeHidden: true,
    });
    expect(pyComplete.allPassed).toBe(true);
  });
});
