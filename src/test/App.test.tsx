import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { App } from '@/app/App';
import { formatDatabasePath } from '@/lib/formatPath';
import { mockTauriCommand } from '@/test/setup';

const mockAppInfo = {
  name: 'CodeCompass',
  version: '0.1.1',
  buildTimestamp: '2026-01-01T00:00:00Z',
};

const mockDbStatus = {
  connected: true,
  databasePath: '/tmp/test.db',
  migrationVersion: 1,
};

describe('App', () => {
  beforeEach(() => {
    mockTauriCommand('get_application_info', async () => mockAppInfo);
    mockTauriCommand('get_database_status', async () => mockDbStatus);
    mockTauriCommand('list_indexed_folders_command', async () => []);
  });

  it('renders the application shell with brand text', async () => {
    render(<App />);
    expect(await screen.findByText('CodeCompass')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /repository workspace/i }),
    ).toBeInTheDocument();
  });

  it('imports a public GitHub repository, analyzes it, and opens its graph', async () => {
    const calls: unknown[] = [];
    const folder = {
      id: 3,
      name: 'example',
      path: '/example',
      lastSuccessfulScanAt: null,
    };
    mockTauriCommand('prepare_repository', (args) => {
      calls.push(args?.source);
      return folder;
    });
    mockTauriCommand('scan_and_analyze_workspace', (args) => {
      calls.push(args?.workspaceId);
    });
    mockTauriCommand('list_indexed_folders_command', () => [folder]);
    mockTauriCommand('get_dependency_graph', () => {
      throw new Error('Graph fixture loaded');
    });

    const user = userEvent.setup();
    render(<App />);
    await user.type(
      screen.getByLabelText('Public GitHub repository'),
      'example/atlas',
    );
    await user.click(
      screen.getByRole('button', { name: /import and analyze/i }),
    );
    expect(await screen.findByText('Graph fixture loaded')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('3');
    expect(calls).toEqual([{ kind: 'github', address: 'example/atlas' }, 3]);
  });

  it('keeps the GitHub address available after a download error', async () => {
    mockTauriCommand('prepare_repository', () => {
      throw new Error('GitHub did not return a public source archive.');
    });
    const user = userEvent.setup();
    render(<App />);
    const address = screen.getByLabelText('Public GitHub repository');
    await user.type(address, 'example/private');
    await user.click(
      screen.getByRole('button', { name: /import and analyze/i }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'GitHub did not return',
    );
    expect(address).toBeEnabled();
    expect(address).toHaveValue('example/private');
  });

  it('shows the home page with application version on initial load', async () => {
    render(<App />);
    expect(await screen.findByText('0.1.1')).toBeInTheDocument();
  });

  it('shows database status in Settings', async () => {
    render(<App initialEntries={['/settings']} />);
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('/tmp/test.db')).toBeInTheDocument();
  });

  it('redacts the Windows user profile from the displayed database path', () => {
    expect(
      formatDatabasePath(
        'C:\\Users\\Developer\\AppData\\Roaming\\io.github.jellyraytian.codecompass\\codecompass.db',
      ),
    ).toBe('%APPDATA%\\io.github.jellyraytian.codecompass\\codecompass.db');
  });

  it('navigates to the Workspaces page and shows empty state', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('link', { name: 'Workspaces' }));
    expect(
      await screen.findByText('No indexed folders yet'),
    ).toBeInTheDocument();
  });

  it('loads the persisted file count when the Workspaces page opens', async () => {
    mockTauriCommand('list_indexed_folders_command', async () => [
      {
        id: 1,
        displayName: 'CodeCompass',
        absolutePath: 'D:\\CodeCompass',
        addedAt: 1,
        lastSuccessfulScanAt: 2,
        scanStatus: 'idle',
        availability: 'available',
        monitoringEnabled: false,
      },
    ]);
    mockTauriCommand('get_scan_status', async () => ({
      run: {
        id: 2,
        workspaceId: 1,
        status: 'completed',
        startedAt: 1,
        completedAt: 2,
        filesProcessed: 206,
        filesIndexed: 44,
        warningCount: 0,
        errorCount: 0,
        phase: 'finished',
        errorMessage: null,
      },
      fileCount: 44,
    }));

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('link', { name: 'Workspaces' }));

    expect(await screen.findByText('44')).toBeInTheDocument();
  });

  it('navigates to the Settings page', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('link', { name: /settings/i }));
    expect(await screen.findByText('Database Status')).toBeInTheDocument();
  });

  it('navigates to the Insights page and shows folder selector', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('link', { name: /insights/i }));
    expect(
      await screen.findByRole('heading', { name: 'Insights' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Select a folder/)).toBeInTheDocument();
  });

  it('keeps the selected repository when switching between analysis views', async () => {
    mockTauriCommand('list_indexed_folders_command', async () => [
      { id: 3, name: 'Local sample' },
    ]);
    mockTauriCommand('get_workspace_insights', async () => ({
      entryPoints: [],
      readingPath: [],
      findings: [],
    }));
    const healthIds: unknown[] = [];
    mockTauriCommand('get_repository_health', async (args) => {
      healthIds.push(args?.workspaceId);
      throw new Error('Health is unavailable for this fixture');
    });

    const user = userEvent.setup();
    render(<App initialEntries={['/insights?workspaceId=3']} />);
    const insights = await screen.findByRole('combobox');
    expect(insights).toHaveValue('3');
    await user.click(screen.getByRole('link', { name: /health/i }));
    expect(
      await screen.findByText('Health is unavailable for this fixture'),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('3');
    expect(healthIds).toEqual([3]);
  });

  it('opens dependency evidence and follows a referenced file', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    mockTauriCommand('list_indexed_folders_command', async () => [
      { id: 1, name: 'Example' },
    ]);
    mockTauriCommand('get_dependency_graph', async () => ({
      nodes: ['entry.ts', 'helper.ts'].map((name, index) => ({
        fileId: index + 1,
        name,
        relativePath: 'src/' + name,
        extension: 'ts',
      })),
      edges: [{ sourceFileId: 1, targetFileId: 2, importType: 'import' }],
      cycles: [],
      totalFiles: 2,
      totalImports: 1,
      truncated: false,
    }));
    try {
      const user = userEvent.setup();
      render(<App initialEntries={['/graph?workspaceId=1']} />);
      fireEvent.click(await screen.findByText('entry.ts'));
      expect(
        await screen.findByRole('heading', { name: 'entry.ts' }),
      ).toBeInTheDocument();
      await user.click(
        screen.getByRole('button', { name: 'Focus direct dependencies' }),
      );
      expect(
        screen.getByRole('button', { name: 'Show full map' }),
      ).toHaveAttribute('aria-pressed', 'true');
      await user.click(screen.getByRole('button', { name: /src\/helper.ts/ }));
      expect(
        await screen.findByRole('heading', { name: 'helper.ts' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'View source' })).toHaveAttribute(
        'href',
        '/viewer?workspaceId=1&path=src%2Fhelper.ts',
      );
      await user.click(
        screen.getByRole('button', { name: 'Close file details' }),
      );
      expect(
        screen.queryByRole('heading', { name: 'helper.ts' }),
      ).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('loads the source viewer on demand', async () => {
    render(<App initialEntries={['/viewer']} />);
    expect(await screen.findByText('No file selected')).toBeInTheDocument();
  });

  it('shows error state when workspace list fails', async () => {
    mockTauriCommand('list_indexed_folders_command', async () => {
      throw new Error('database locked');
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('link', { name: 'Workspaces' }));
    expect(
      await screen.findByText('Failed to load indexed folders'),
    ).toBeInTheDocument();
  });

  it('retry button appears on error state', async () => {
    mockTauriCommand('list_indexed_folders_command', async () => {
      throw new Error('transient');
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('link', { name: 'Workspaces' }));
    const retry = await screen.findByRole('button', { name: /retry/i });
    expect(retry).toBeInTheDocument();
  });
});
