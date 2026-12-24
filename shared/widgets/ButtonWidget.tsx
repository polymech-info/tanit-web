import { useEffect, useState, type CSSProperties } from 'react';
import type { CommandButtonKind } from '../customCommands/visuals';
import type { CustomCommandItem } from '../customCommands/types';
import { fetchTablerFilledSvg } from '../tablerIcons/iconSvg';
import { useWidgetAction } from './useWidgetAction';

type ButtonWidgetProps = {
  kind?: CommandButtonKind;
  layout?: 'inline' | 'below';
  size?: 'sm' | 'medium' | 'large';
  state?: 'normal' | 'disabled' | 'hovered' | 'active' | 'fault';
  label?: string;
  tooltip?: string;
  icon?: string;
  tint?: string;
  commandId?: string;
  action?: CustomCommandItem;
  disabled?: boolean;
  isEditMode?: boolean;
  className?: string;
  style?: CSSProperties;
};

function iconFallback(icon?: string, label?: string): string {
  const source = icon || label || 'button';
  const parts = source.split(/[-_\s]+/).filter(Boolean);
  return (parts.length > 1 ? parts.slice(0, 2).map((part) => part[0]).join('') : source.slice(0, 2)).toUpperCase();
}

export default function ButtonWidget({
  kind = 'button',
  layout = 'inline',
  size = 'medium',
  state = 'normal',
  label,
  tooltip,
  icon = 'settings',
  tint = '#7F33F0',
  commandId,
  action,
  disabled = false,
  isEditMode = false,
  className = '',
  style,
}: ButtonWidgetProps) {
  const command = useWidgetAction(action, { commandId, isEditMode });
  const [iconSvg, setIconSvg] = useState('');

  const iconOnly = kind === 'icon-button';
  const dropdown = kind === 'dropdown-button';
  const effectiveDisabled = disabled || state === 'disabled';
  const actionId = command.id || commandId;
  const resolvedLabel = label || (iconOnly ? '' : actionId || 'Button');
  const accessibleLabel = label || tooltip || actionId || icon || 'Button';
  const title = tooltip || resolvedLabel;
  const showLabel = !!resolvedLabel;
  const isBelow = layout === 'below';

  // Outer button sizing — inline uses fixed height, below uses padding
  const sizeClass = isBelow
    ? { sm: 'px-2 py-2', medium: 'px-3 py-2.5', large: 'px-4 py-3' }[size]
    : {
        sm: showLabel ? 'h-8 px-3 text-xs' : 'h-8 w-8 px-0',
        medium: showLabel ? 'h-10 px-4 text-sm' : 'h-10 w-10 px-0',
        large: showLabel ? 'h-12 px-5 text-base' : 'h-12 w-12 px-0',
      }[size];

  const labelSizeClass = isBelow
    ? { sm: 'text-[10px]', medium: 'text-xs', large: 'text-sm' }[size]
    : '';

  // Icon badge — bigger in below layout
  const iconBadgeSizeClass = isBelow
    ? {
        sm: '[&>svg]:h-4 [&>svg]:w-4 h-7 w-7 text-[11px]',
        medium: '[&>svg]:h-5 [&>svg]:w-5 h-9 w-9 text-[13px]',
        large: '[&>svg]:h-6 [&>svg]:w-6 h-11 w-11 text-base',
      }[size]
    : {
        sm: '[&>svg]:h-3 [&>svg]:w-3 h-4 w-4 text-[9px]',
        medium: '[&>svg]:h-3.5 [&>svg]:w-3.5 h-5 w-5 text-[10px]',
        large: '[&>svg]:h-4 [&>svg]:w-4 h-6 w-6 text-[11px]',
      }[size];

  // Inner layout span — isolated from className so user flex classes can't interfere
  const innerLayoutClass = isBelow
    ? 'flex flex-col items-center justify-center gap-1.5'
    : 'inline-flex flex-row items-center justify-center gap-2';

  const visualState = command.status === 'running' ? 'active' : command.status === 'fault' ? 'fault' : state;
  const stateClass = {
    normal: 'border-border/50 bg-card text-card-foreground shadow-sm hover:border-primary/35 hover:bg-muted/70 hover:shadow-md active:scale-[0.99]',
    hovered: 'border-primary/35 bg-muted/70 text-card-foreground shadow-md',
    active: 'border-primary/50 bg-primary/10 text-primary shadow-md ring-2 ring-primary/15',
    fault: 'border-destructive/45 bg-destructive/10 text-destructive shadow-sm ring-2 ring-destructive/10',
    disabled: 'border-border/35 bg-muted/50 text-muted-foreground opacity-60 shadow-none',
  }[effectiveDisabled ? 'disabled' : visualState];

  useEffect(() => {
    if (!icon) {
      setIconSvg('');
      return;
    }
    let cancelled = false;
    void fetchTablerFilledSvg(icon).then((svg) => {
      if (!cancelled) setIconSvg(svg);
    });
    return () => {
      cancelled = true;
    };
  }, [icon]);

  const iconNode = icon && iconSvg ? (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded font-semibold text-white ${iconBadgeSizeClass}`}
      style={{ backgroundColor: tint, color: '#fff' }}
      aria-hidden="true"
      title={icon}
      dangerouslySetInnerHTML={{ __html: iconSvg }}
    />
  ) : icon ? (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded font-semibold text-white ${iconBadgeSizeClass}`}
      style={{ backgroundColor: tint, color: '#fff' }}
      aria-hidden="true"
      title={icon}
    >
      {iconFallback(icon, accessibleLabel)}
    </span>
  ) : null;

  return (
    <div className="pm-command-button-widget w-full flex-1 flex items-stretch">
      <button
        type="button"
        className={[
          'w-full select-none rounded-md border font-medium transition-all duration-150',
          'focus-visible:outline-none /50 focus-visible:ring-offset-2',
          // Always keep centering so the inner layout span stays centered regardless
          // of what flex classes the user adds via className.
          'flex items-center justify-center',
          effectiveDisabled ? 'cursor-not-allowed' : 'cursor-pointer',
          sizeClass,
          stateClass,
          className,
        ].filter(Boolean).join(' ')}
        style={style}
        title={title}
        aria-label={accessibleLabel}
        aria-pressed={visualState === 'active' ? true : undefined}
        disabled={effectiveDisabled}
        data-command-id={actionId || undefined}
        onClick={() => {
          if (effectiveDisabled) return;
          void command.click();
        }}
      >
        {/* Inner span owns the layout — isolated from className so user flex classes can't bleed in */}
        <span className={innerLayoutClass}>
          {iconNode}
          {showLabel ? (
            <span className={isBelow ? `leading-none text-center ${labelSizeClass}` : 'min-w-0 truncate leading-none'}>
              {resolvedLabel}
            </span>
          ) : null}
          {dropdown ? <span className="text-xs opacity-70" aria-hidden="true">v</span> : null}
        </span>
      </button>
    </div>
  );
}
