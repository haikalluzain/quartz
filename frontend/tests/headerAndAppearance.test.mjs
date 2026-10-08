import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcDir = path.resolve(__dirname, '../src');
const rootDir = path.resolve(__dirname, '../..');

describe('Header & Appearance Refinements', () => {
  it('verifies Header does not render wordmark, VCS pill, or connection latency pill', () => {
    const headerContent = fs.readFileSync(path.join(srcDir, 'components/Header.tsx'), 'utf-8');

    // 1. No wordmark in Header
    assert.ok(
      !headerContent.includes('Editorial Wordmark'),
      'Header should no longer contain Editorial Wordmark'
    );
    assert.ok(
      !headerContent.includes('font-serif italic text-sm font-normal text-[#FAF9F5]'),
      'Header should not render font-serif Quartz text'
    );

    // 2. No VCS #main pill
    assert.ok(
      !headerContent.includes('VCS Branch Pill'),
      'Header should no longer contain VCS Branch Pill'
    );
    assert.ok(
      !headerContent.includes('#main') && !headerContent.includes('v0.1.0'),
      'Header should not render #main or v0.1.0'
    );

    // 3. No connection name / latency pill
    assert.ok(
      !headerContent.includes('activeConn?.name'),
      'Header should no longer render connection name pill'
    );
    assert.ok(
      !headerContent.includes('latencyMs.toFixed(0)'),
      'Header should no longer render latency pill'
    );

    // 4. Disconnect button is preserved
    assert.ok(
      headerContent.includes('title="Disconnect Database"'),
      'Header must preserve the Disconnect Database button'
    );
  });

  it('verifies WorkspaceSelector uses UI font-sans for workspace name and inputs', () => {
    const wsContent = fs.readFileSync(path.join(srcDir, 'components/WorkspaceSelector.tsx'), 'utf-8');

    // Workspace name in header button
    assert.ok(
      wsContent.includes('className="font-sans font-medium text-xs tracking-tight text-[#FAF9F5] max-w-[140px] truncate"'),
      'WorkspaceSelector header pill must use font-sans'
    );

    // Workspace name in list item
    assert.ok(
      wsContent.includes('className="font-sans text-xs truncate"'),
      'WorkspaceSelector list items must use font-sans'
    );

    // No font-mono on workspace name elements
    assert.ok(
      !wsContent.includes('font-mono font-medium text-xs tracking-tight text-[#FAF9F5]'),
      'WorkspaceSelector must not use font-mono for workspace name'
    );
  });

  it('verifies macOS application metadata and plists are renamed to Quartz', () => {
    const devPlist = fs.readFileSync(path.join(rootDir, 'bin/quartz.dev.app/Contents/Info.plist'), 'utf-8');
    const darwinPlist = fs.readFileSync(path.join(rootDir, 'build/darwin/Info.plist'), 'utf-8');
    const configYml = fs.readFileSync(path.join(rootDir, 'build/config.yml'), 'utf-8');

    assert.ok(devPlist.includes('<string>Quartz</string>'), 'Dev Info.plist must have CFBundleName Quartz');
    assert.ok(!devPlist.includes('My Product'), 'Dev Info.plist must not have My Product');

    assert.ok(darwinPlist.includes('<string>Quartz</string>'), 'Darwin Info.plist must have CFBundleName Quartz');
    assert.ok(!darwinPlist.includes('My Product'), 'Darwin Info.plist must not have My Product');

    assert.ok(configYml.includes('productName: "Quartz"'), 'config.yml must set productName to Quartz');
  });

  it('verifies index.css defines compact theme radius tokens matching Antigravity app styling', () => {
    const cssContent = fs.readFileSync(path.join(srcDir, 'index.css'), 'utf-8');

    assert.ok(cssContent.includes('@theme'), 'index.css must define @theme');
    assert.ok(cssContent.includes('--radius: 3px'), 'index.css must define compact default radius');
    assert.ok(cssContent.includes('--radius-md: 4px'), 'index.css must define compact md radius');
    assert.ok(cssContent.includes('--radius-lg: 6px'), 'index.css must define compact lg radius');
  });

  it('verifies modals and command palette use compact rounded-md borders', () => {
    const cmdPalette = fs.readFileSync(path.join(srcDir, 'components/CommandPalette.tsx'), 'utf-8');
    const connModal = fs.readFileSync(path.join(srcDir, 'components/ConnectionModal.tsx'), 'utf-8');
    const confirmModal = fs.readFileSync(path.join(srcDir, 'components/ConfirmModal.tsx'), 'utf-8');

    assert.ok(cmdPalette.includes('rounded-md shadow-2xl'), 'CommandPalette should use rounded-md');
    assert.ok(connModal.includes('rounded-md shadow-2xl'), 'ConnectionModal should use rounded-md');
    assert.ok(confirmModal.includes('rounded-md shadow-2xl'), 'ConfirmModal should use rounded-md');
  });

  it('verifies native macOS titlebar configuration with MacTitleBarHidden and Header space reservation', () => {
    const mainGoContent = fs.readFileSync(path.join(rootDir, 'main.go'), 'utf-8');
    const headerContent = fs.readFileSync(path.join(srcDir, 'components/Header.tsx'), 'utf-8');

    // 1. main.go uses native MacTitleBarHidden without NSToolbar for compact corner radius matching Antigravity
    assert.ok(
      mainGoContent.includes('TitleBar:                application.MacTitleBarHidden'),
      'main.go should configure MacTitleBarHidden for compact corner radius and native traffic lights'
    );
    assert.ok(
      mainGoContent.includes('InvisibleTitleBarHeight: 40'),
      'main.go should configure InvisibleTitleBarHeight to match header height'
    );
    assert.ok(
      mainGoContent.includes('setupTrafficLights'),
      'main.go should register setupTrafficLights hook to position traffic lights with custom padding'
    );
    assert.ok(
      !mainGoContent.includes('Frameless: true'),
      'main.go must not be Frameless: true so AppKit preserves native window controls'
    );

    // 2. Header.tsx uses h-[40px], reserves space for padded native macOS traffic lights, and wires double-click maximize
    assert.ok(
      headerContent.includes('h-[40px]'),
      'Header.tsx should use h-[40px] to align vertically with padded native macOS traffic lights'
    );
    assert.ok(
      headerContent.includes('w-[96px]'),
      'Header.tsx should reserve horizontal space for padded native macOS traffic lights'
    );
    assert.ok(
      headerContent.includes('Window.ToggleMaximise()'),
      'Header.tsx should wire Window.ToggleMaximise() on header double-click'
    );

    // 3. Header.tsx delegates traffic lights to native AppKit (no fake HTML buttons)
    assert.ok(
      !headerContent.includes('group/traffic'),
      'Header.tsx should not render fake HTML traffic light buttons'
    );
  });
});

