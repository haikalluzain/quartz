import React, { useState, useMemo } from 'react';
import { Copy, Check } from 'lucide-react';
import { highlightSql } from '../utils/sqlHighlighter';
import { copyToClipboard } from '../utils/clipboard';

export interface SqlPreviewProps {
  sql: string;
  isMySQL?: boolean;
  title?: string;
  className?: string;
}

export const SqlPreview: React.FC<SqlPreviewProps> = ({
  sql,
  isMySQL,
  title = 'GENERATED SQL',
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const success = await copyToClipboard(sql);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const segments = useMemo(() => highlightSql(sql, isMySQL), [sql, isMySQL]);

  if (!sql) return null;

  return (
    <div className={`space-y-1 pt-1 ${className}`}>
      <div className="flex items-center justify-between text-[10px] font-mono text-[#78756D]">
        <span>{title}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 hover:text-[#FAF9F5] transition cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-[#7E9F85]" /> : <Copy className="w-3 h-3 text-[#4FA39C]" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-2.5 rounded bg-[#141413] border border-[#282723] text-[#FAF9F5] font-mono text-[11px] whitespace-pre-wrap select-all overflow-x-auto leading-relaxed">
        {segments.map((seg, i) => (
          <span key={i} className={seg.className}>
            {seg.text}
          </span>
        ))}
      </pre>
    </div>
  );
};
