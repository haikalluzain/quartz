import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';

export interface ContextMenuItem {
  id?: string;
  label?: string;
  icon?: React.ReactNode;
  shortcut?: string;
  danger?: boolean;
  divider?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children?: ContextMenuItem[];
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, items, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [adjustedPos, setAdjustedPos] = useState({ x, y });
  const [activeSubmenuIndex, setActiveSubmenuIndex] = useState<number | null>(null);

  // Viewport boundary clamping
  useEffect(() => {
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      const padding = 8;
      let newX = x;
      let newY = y;

      if (x + rect.width > window.innerWidth - padding) {
        newX = Math.max(padding, window.innerWidth - rect.width - padding);
      }
      if (y + rect.height > window.innerHeight - padding) {
        newY = Math.max(padding, window.innerHeight - rect.height - padding);
      }
      setAdjustedPos({ x: newX, y: newY });
    }
  }, [x, y]);

  // Click outside and ESC dismiss
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      style={{ left: `${adjustedPos.x}px`, top: `${adjustedPos.y}px` }}
      className="fixed z-50 min-w-[200px] max-w-[280px] bg-[#181816] border border-[#282723] rounded shadow-2xl py-1 text-xs select-none backdrop-blur animate-in fade-in zoom-in-95 duration-100 font-sans"
    >
      {items.map((item, index) => {
        if (item.divider) {
          return <div key={`div-${index}`} className="my-1 border-t border-[#282723]" />;
        }

        const hasSubmenu = item.children && item.children.length > 0;
        const isSubmenuOpen = activeSubmenuIndex === index;

        return (
          <div
            key={item.id || item.label || index}
            className="relative"
            onMouseEnter={() => hasSubmenu && setActiveSubmenuIndex(index)}
            onMouseLeave={() => hasSubmenu && setActiveSubmenuIndex(null)}
          >
            <button
              disabled={item.disabled}
              onClick={(e) => {
                e.stopPropagation();
                if (item.disabled) return;
                if (!hasSubmenu && item.onClick) {
                  item.onClick();
                  onClose();
                }
              }}
              className={`w-full flex items-center justify-between px-3 py-1.5 text-left transition ${
                item.disabled
                  ? 'opacity-40 cursor-not-allowed text-[#78756D]'
                  : item.danger
                  ? 'hover:bg-[#C97A72]/15 text-[#C97A72] cursor-pointer'
                  : 'hover:bg-[#22211E] text-[#FAF9F5] cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                {item.icon && <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center text-[#B5B2AA]">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 ml-2">
                {item.shortcut && (
                  <span className="font-mono text-[10px] text-[#78756D]">{item.shortcut}</span>
                )}
                {hasSubmenu && <ChevronRight className="w-3 h-3 text-[#78756D]" />}
              </div>
            </button>

            {/* Nested Submenu */}
            {hasSubmenu && isSubmenuOpen && (
              <div className="absolute left-full -top-1 ml-0.5 min-w-[190px] max-w-[260px] bg-[#181816] border border-[#282723] rounded shadow-2xl py-1 z-50">
                {item.children!.map((sub, sIdx) => {
                  if (sub.divider) {
                    return <div key={`sdiv-${sIdx}`} className="my-1 border-t border-[#282723]" />;
                  }
                  return (
                    <button
                      key={sub.id || sub.label || sIdx}
                      disabled={sub.disabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (sub.disabled) return;
                        if (sub.onClick) {
                          sub.onClick();
                          onClose();
                        }
                      }}
                      className={`w-full flex items-center justify-between px-3 py-1.5 text-left transition ${
                        sub.disabled
                          ? 'opacity-40 cursor-not-allowed text-[#78756D]'
                          : sub.danger
                          ? 'hover:bg-[#C97A72]/15 text-[#C97A72] cursor-pointer'
                          : 'hover:bg-[#22211E] text-[#FAF9F5] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        {sub.icon && <span className="w-3.5 h-3.5 shrink-0 text-[#B5B2AA]">{sub.icon}</span>}
                        <span className="truncate">{sub.label}</span>
                      </div>
                      {sub.shortcut && (
                        <span className="font-mono text-[10px] text-[#78756D] ml-2">{sub.shortcut}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
