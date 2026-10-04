import React from 'react';
import { Search, Plus, Database, Sparkles, Command } from 'lucide-react';

interface EmptyWorkspaceScreenProps {
  onNewQuery: () => void;
  onOpenCmdPalette: () => void;
  onAddConnection: () => void;
  hasConnections: boolean;
}

export const EmptyWorkspaceScreen: React.FC<EmptyWorkspaceScreenProps> = ({
  onNewQuery,
  onOpenCmdPalette,
  onAddConnection,
  hasConnections,
}) => {
  return (
    <div className="flex-1 flex flex-col items-center justify-center bg-[#141413] px-6 text-center select-none animate-fadeIn">
      {/* Background Decorative Pattern / Glow */}
      <div className="relative mb-6">
        <div className="w-20 h-20 rounded-lg bg-[#1F1E1B] border border-[#282723] flex items-center justify-center shadow-2xl relative z-10 group">
          <Database className="w-10 h-10 text-[#4FA39C] transition duration-300 group-hover:scale-105" />
          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#181816] border border-[#282723] flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-[#E6B450]" />
          </div>
        </div>
        <div className="absolute -inset-4 bg-[#4FA39C]/5 rounded-full blur-xl -z-0"></div>
      </div>

      {/* Primary Headline */}
      <h2 className="text-lg font-medium text-[#FAF9F5] tracking-tight">
        No Open Query Consoles
      </h2>
      <p className="text-xs text-[#78756D] max-w-sm mt-1.5 mb-6 leading-relaxed">
        {hasConnections
          ? 'Open a new SQL console or double-click a table in the sidebar to inspect schema and query records.'
          : 'Get started by connecting a database source to your active workspace.'}
      </p>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-center gap-2.5 mb-8">
        <button
          onClick={onNewQuery}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded bg-[#1C1B18] hover:bg-[#24231F] text-[#FAF9F5] border border-[#282723] hover:border-[#383631] text-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-accent" />
          <span>New Query Console</span>
        </button>

        <button
          onClick={onOpenCmdPalette}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded bg-[#1C1B18] hover:bg-[#24231F] text-[#FAF9F5] border border-[#282723] hover:border-[#383631] text-xs transition cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 text-[#78756D]" />
          <span>Command Palette</span>
          <kbd className="text-[10px] font-mono text-[#78756D] bg-[#141413] px-1.5 py-0.5 rounded border border-[#282723]">
            ⌘K
          </kbd>
        </button>

        {!hasConnections && (
          <button
            onClick={onAddConnection}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded bg-[#1C1B18] hover:bg-[#24231F] text-[#FAF9F5] border border-[#282723] hover:border-[#383631] text-xs transition cursor-pointer"
          >
            <Database className="w-3.5 h-3.5 text-[#7E9F85]" />
            <span>Add Data Source</span>
          </button>
        )}
      </div>

      {/* Keyboard Shortcuts Cheat-sheet */}
      <div className="border border-[#22211E] bg-[#181816]/60 rounded-md p-3 max-w-md w-full text-left">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#78756D] mb-2 font-medium flex items-center gap-1.5">
          <Command className="w-3 h-3 text-[#4FA39C]" />
          <span>Quick Shortcuts</span>
        </div>
        <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#9B9A93] text-[11px]">Command Palette</span>
            <kbd className="text-[10px] font-mono text-[#78756D] bg-[#141413] px-1.5 py-0.5 rounded border border-[#282723]">
              ⌘K
            </kbd>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#9B9A93] text-[11px]">Run Query</span>
            <kbd className="text-[10px] font-mono text-[#78756D] bg-[#141413] px-1.5 py-0.5 rounded border border-[#282723]">
              ⌘↵
            </kbd>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#9B9A93] text-[11px]">Open Table Data</span>
            <span className="text-[10px] font-mono text-[#78756D]">Double-Click</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#9B9A93] text-[11px]">Inspect Structure</span>
            <span className="text-[10px] font-mono text-[#78756D]">Right-Click</span>
          </div>
        </div>
      </div>
    </div>
  );
};
