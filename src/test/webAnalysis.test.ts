import { describe, expect, it } from 'vitest';

import { analyzeWebSnapshot } from '@/lib/webAnalysis';

describe('analyzeWebSnapshot', () => {
  it('resolves relative, aliased and dynamic imports without executing code', () => {
    const analysis = analyzeWebSnapshot([
      {
        id: 1,
        path: 'src/index.ts',
        content:
          "import type { Value } from '@/types'; export { run } from './run.js'; const later = import('./run.js');",
      },
      {
        id: 2,
        path: 'src/run.ts',
        content: "import './index'; export const run = () => {};",
      },
      { id: 3, path: 'src/types.ts', content: 'export type Value = string;' },
      { id: 4, path: 'src/broken.ts', content: 'export const never = {{{' },
    ]);

    expect(analysis.graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceFileId: 1,
          targetFileId: 3,
          importType: 'import',
        }),
        expect.objectContaining({
          sourceFileId: 1,
          targetFileId: 2,
          importType: 're-export',
        }),
        expect.objectContaining({
          sourceFileId: 1,
          targetFileId: 2,
          importType: 'dynamic import',
        }),
      ]),
    );
    expect(analysis.graph.cycles[0]?.filePaths).toEqual([
      'src/index.ts',
      'src/run.ts',
      'src/index.ts',
    ]);
    expect(analysis.graph.totalFiles).toBe(4);
    expect(
      analysis.insights.readingPath.map((item) => item.relativePath),
    ).toContain('src/types.ts');
  });
});
