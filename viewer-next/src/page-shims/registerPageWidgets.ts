import { lazy } from 'react';
import { Activity, FileText, FolderOpen, History, Link2, MousePointerClick, Receipt, Wallet, ScrollText, Workflow } from 'lucide-react';
import { COMMAND_BUTTON_KIND_OPTIONS, COMMAND_VISUAL_COLOR_PRESETS } from '@pm/shared/customCommands/visuals';
import { translate } from '@/i18n';
import { widgetRegistry } from '@/modules/pages/widgets/widgetRegistry';
import { registerAllWidgets as registerUpstreamWidgets } from '../pages/modules/pages/widgets/registerPageWidgets';

type WidgetProps = Record<string, any>;

const ENABLE_HOME_WIDGETS = import.meta.env.VITE_PAGE_HOME_WIDGETS === 'true';

const HomeWidgetPastSessions = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-past-sessions').then((m) => ({
    default: m.HomeWidgetPastSessions,
  })),
);
const HomeWidgetMruFolders = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-mru-folders').then((m) => ({
    default: m.HomeWidgetMruFolders,
  })),
);
const HomeWidgetMruFiles = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-mru-files').then((m) => ({
    default: m.HomeWidgetMruFiles,
  })),
);
const HomeWidgetXbloxFiles = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-xblox-files').then((m) => ({
    default: m.HomeWidgetXbloxFiles,
  })),
);
const HomeWidgetSpendingBalance = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-spending-balance').then((m) => ({
    default: m.HomeWidgetSpendingBalance,
  })),
);
const HomeWidgetSpendingBudget = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-spending-budget').then((m) => ({
    default: m.HomeWidgetSpendingBudget,
  })),
);
const HomeWidgetSpendingLogs = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-spending-logs').then((m) => ({
    default: m.HomeWidgetSpendingLogs,
  })),
);
const HomeWidgetServerStatus = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-server-status').then((m) => ({
    default: m.HomeWidgetServerStatus,
  })),
);
const HomeWidgetLinks = lazy(() =>
  import('@/modules/pages/widgets-native/home-widget-links-view').then((m) => ({
    default: m.HomeWidgetLinks,
  })),
);

const ButtonWidget = lazy(() => import('@pm/shared/widgets/ButtonWidget'));

export function registerAllWidgets() {
  // Delegate to upstream — registers html, tabs, markdown, layout-container,
  // photo-*, gallery, file-browser, page-card, menu, etc. all gated by their
  // respective VITE_PAGE_EDITOR_* flags already defined in rspack.config.js.
  registerUpstreamWidgets();

  // ── Shim-only: command button ─────────────────────────────────────────────
  widgetRegistry.register<WidgetProps>({
    component: ButtonWidget,
    metadata: {
      id: 'command-button',
      name: translate('Button'),
      category: 'custom',
      description: translate('Display a command-ready button. Command execution is wired separately.'),
      icon: MousePointerClick,
      defaultProps: {
        kind: 'button',
        layout: 'inline',
        size: 'medium',
        state: 'normal',
        label: '',
        tooltip: '',
        icon: 'settings',
        tint: COMMAND_VISUAL_COLOR_PRESETS[0],
        commandId: '',
        action: {},
        disabled: false,
      },
      configSchema: {
        kind: {
          type: 'select',
          label: 'Button Type',
          description: 'Simple, icon-only, or dropdown-style command button',
          options: COMMAND_BUTTON_KIND_OPTIONS,
          default: 'button',
        },
        layout: {
          type: 'select',
          label: 'Layout',
          description: 'Icon and label arrangement',
          options: [
            { value: 'inline', label: 'Inline (icon left, label right)' },
            { value: 'below', label: 'Below (icon top, label bottom)' },
          ],
          default: 'inline',
        },
        label: {
          type: 'text',
          label: 'Label',
          description: 'Visible label. Icon buttons may leave this empty.',
          default: '',
        },
        size: {
          type: 'select',
          label: 'Size',
          description: 'Small, medium, or large button size',
          options: [
            { value: 'sm', label: 'Small' },
            { value: 'medium', label: 'Medium' },
            { value: 'large', label: 'Large' },
          ],
          default: 'medium',
        },
        state: {
          type: 'select',
          label: 'State',
          description: 'Preset visual state for the button',
          options: [
            { value: 'normal', label: 'Normal' },
            { value: 'disabled', label: 'Disabled' },
            { value: 'hovered', label: 'Hovered' },
            { value: 'active', label: 'Active / running' },
            { value: 'fault', label: 'Fault' },
          ],
          default: 'normal',
        },
        appearance: {
          type: 'commandAppearance',
          label: 'Appearance',
          description: 'Symbol, tint, and hover text',
          default: null,
        },
        action: {
          type: 'commandRunner',
          label: 'Action',
          description: 'Reserved for command or XBlox execution in the next slice',
          default: {},
        },
        disabled: {
          type: 'boolean',
          label: 'Disabled',
          description: 'Render the button in a disabled state',
          default: false,
        },
      },
      minSize: { width: 160, height: 56 },
      resizable: true,
      tags: ['button', 'command', 'action', 'xblox'],
    },
  });

  // ── Shim-only: native home widgets ────────────────────────────────────────
  if (ENABLE_HOME_WIDGETS) {
    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetPastSessions,
      metadata: {
        id: 'home-past-sessions',
        name: translate('Past Sessions'),
        category: 'system',
        description: translate('List recent chat sessions with artifact previews'),
        icon: History,
        defaultProps: {
          title: 'Past Sessions',
          maxItems: 10,
          showArtifacts: true,
        },
        configSchema: {
          title: {
            type: 'string',
            label: 'Caption',
            description: 'Section heading shown above the list (leave empty to hide)',
            default: 'Past Sessions',
          },
          maxItems: {
            type: 'number',
            label: 'Max sessions',
            description: 'Maximum number of sessions to show',
            default: 10,
          },
          showArtifacts: {
            type: 'boolean',
            label: 'Show file chips',
            description: 'Show changed/output files below each session',
            default: true,
          },
        },
        minSize: { width: 320, height: 200 },
        resizable: true,
        tags: ['home', 'sessions', 'history', 'chat'],
      },
    });

    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetMruFolders,
      metadata: {
        id: 'home-mru-folders',
        name: translate('Recent Folders'),
        category: 'system',
        description: translate('Most recently used folders from chat sessions'),
        icon: FolderOpen,
        defaultProps: {
          title: 'Recent Folders',
          maxItems: 6,
        },
        configSchema: {
          title: {
            type: 'string',
            label: 'Caption',
            description: 'Section heading shown above the list (leave empty to hide)',
            default: 'Recent Folders',
          },
          maxItems: {
            type: 'number',
            label: 'Max folders',
            description: 'Maximum number of folders to show',
            default: 6,
          },
        },
        minSize: { width: 280, height: 150 },
        resizable: true,
        tags: ['home', 'folders', 'mru', 'recent'],
      },
    });

    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetMruFiles,
      metadata: {
        id: 'home-mru-files',
        name: translate('Recent Files'),
        category: 'system',
        description: translate('Most recently used files from chat sessions'),
        icon: FileText,
        defaultProps: {
          title: 'Recent Files',
          maxItems: 8,
        },
        configSchema: {
          title: {
            type: 'string',
            label: 'Caption',
            description: 'Section heading shown above the list (leave empty to hide)',
            default: 'Recent Files',
          },
          maxItems: {
            type: 'number',
            label: 'Max files',
            description: 'Maximum number of files to show',
            default: 8,
          },
        },
        minSize: { width: 280, height: 150 },
        resizable: true,
        tags: ['home', 'files', 'mru', 'recent'],
      },
    });

    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetXbloxFiles,
      metadata: {
        id: 'home-xblox-files',
        name: translate('Recent Outputs'),
        category: 'system',
        description: translate('Files produced by commands (CLI and xblox)'),
        icon: Workflow,
        defaultProps: {
          title: 'Recent Outputs',
          maxItems: 8,
        },
        configSchema: {
          title: {
            type: 'string',
            label: 'Caption',
            description: 'Section heading shown above the list (leave empty to hide)',
            default: 'Recent Outputs',
          },
          maxItems: {
            type: 'number',
            label: 'Max files',
            description: 'Maximum number of artifact paths to show',
            default: 8,
          },
        },
        minSize: { width: 280, height: 150 },
        resizable: true,
        tags: ['home', 'files', 'xblox', 'artifacts', 'recent'],
      },
    });

    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetSpendingBalance,
      metadata: {
        id: 'home-spending-balance',
        name: translate('Spend'),
        category: 'system',
        description: translate('Granted credits, weekly model table, and 90-day lookback'),
        icon: Wallet,
        defaultProps: {
          title: 'Spend',
          daysBack: 90,
          maxModels: 20,
          updateIntervalMin: 3,
        },
        configSchema: {
          title: {
            type: 'string',
            label: 'Caption',
            description: 'Section heading (leave empty to hide)',
            default: 'Spend',
          },
          daysBack: {
            type: 'number',
            label: '90-day fallback',
            description: 'Lookback used when the 90-day range is selected',
            default: 90,
          },
          maxModels: {
            type: 'number',
            label: 'Rows per page',
            description: 'Models shown per page (sortable columns)',
            default: 20,
          },
          updateIntervalMin: {
            type: 'number',
            label: 'Update interval (minutes)',
            description: 'How often to refresh spend data (1–1440)',
            default: 3,
            min: 1,
            max: 1440,
          },
        },
        minSize: { width: 320, height: 280 },
        resizable: true,
        tags: ['home', 'spending', 'balance', 'credits', 'ai-gateway'],
      },
    });

    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetSpendingBudget,
      metadata: {
        id: 'home-spending-budget',
        name: translate('Credits'),
        category: 'system',
        description: translate('Granted credits still left to spend'),
        icon: Receipt,
        defaultProps: {
          title: 'Credits',
          updateIntervalMin: 3,
        },
        configSchema: {
          title: {
            type: 'string',
            label: 'Caption',
            description: 'Section heading (leave empty to hide)',
            default: 'Credits',
          },
          updateIntervalMin: {
            type: 'number',
            label: 'Update interval (minutes)',
            description: 'How often to refresh credit data (1–1440)',
            default: 3,
            min: 1,
            max: 1440,
          },
        },
        minSize: { width: 240, height: 120 },
        resizable: true,
        tags: ['home', 'spending', 'budget', 'litellm', 'ai-gateway'],
      },
    });

    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetSpendingLogs,
      metadata: {
        id: 'home-spending-logs',
        name: translate('Spend Logs'),
        category: 'system',
        description: translate('Recent AI gateway spend entries'),
        icon: ScrollText,
        defaultProps: {
          title: 'Recent Spend',
          daysBack: 30,
          maxItems: 20,
          updateIntervalMin: 3,
        },
        configSchema: {
          title: {
            type: 'string',
            label: 'Caption',
            description: 'Section heading (leave empty to hide)',
            default: 'Recent Spend',
          },
          daysBack: {
            type: 'number',
            label: 'Days back',
            description: 'Lookback window for spend logs',
            default: 30,
          },
          maxItems: {
            type: 'number',
            label: 'Rows per page',
            description: 'Log rows shown per page (sortable columns)',
            default: 20,
          },
          updateIntervalMin: {
            type: 'number',
            label: 'Update interval (minutes)',
            description: 'How often to refresh spend logs (1–1440)',
            default: 3,
            min: 1,
            max: 1440,
          },
        },
        minSize: { width: 320, height: 180 },
        resizable: true,
        tags: ['home', 'spending', 'logs', 'ai-gateway'],
      },
    });

    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetServerStatus,
      metadata: {
        id: 'home-server-status',
        name: translate('Service Status'),
        category: 'system',
        description: translate('Notices, Auth/Gateway/CMS probes, and credits remaining'),
        icon: Activity,
        defaultProps: {
          title: 'Services',
          statusUrl: 'https://status.polymech.info/status.json',
          updateIntervalMin: 3,
        },
        configSchema: {
          title: {
            type: 'string',
            label: 'Caption',
            description: 'Section heading (leave empty to hide)',
            default: 'Services',
          },
          statusUrl: {
            type: 'string',
            label: 'Status URL',
            description: 'JSON endpoint for service probes',
            default: 'https://status.polymech.info/status.json',
          },
          updateIntervalMin: {
            type: 'number',
            label: 'Update interval (minutes)',
            description: 'How often to refresh status and spend (1–1440)',
            default: 3,
            min: 1,
            max: 1440,
          },
        },
        minSize: { width: 280, height: 52 },
        resizable: true,
        tags: ['home', 'status', 'auth', 'cms', 'gateway', 'notices', 'spending'],
      },
    });

    widgetRegistry.register<WidgetProps>({
      component: HomeWidgetLinks,
      metadata: {
        id: 'home-links',
        name: translate('Links'),
        category: 'system',
        description: translate('Open http(s) pages, tanit:// links, files, folders, or variable paths'),
        icon: Link2,
        defaultProps: {
          title: '',
          links: [],
        },
        configSchema: {
          title: {
            type: 'text',
            label: 'Caption',
            description: 'Shown only while editing the page',
            default: '',
          },
          links: {
            type: 'linkList',
            label: 'Links',
            description: 'Each target can be https://, tanit://view|open|browse|app, a local path, or a ${VAR}. tanit://browse opens that folder in this window (add ?instance=new for another window). Other tanit:// links use the registered scheme.',
            default: [],
          },
        },
        minSize: { width: 280, height: 120 },
        resizable: true,
        tags: ['home', 'links', 'url', 'tanit', 'files', 'folders', 'variables'],
      },
    });
  }
}
