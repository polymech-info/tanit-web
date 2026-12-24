import React from "react";
import {
  isMermaidLanguage,
  isXbloxLanguage,
  MermaidBlock,
  XbloxBlock,
  type MermaidBlockOptions,
  type XbloxBlockOptions,
} from "@/viewers/markdown/MarkdownRenderer_Extensions";
import { MathBlock } from "@/viewers/markdown/platform/components/MathBlock";
import { getBlock, registerBlock } from "@/viewers/markdown/platform/registries/blockRegistry";

let bootstrapped = false;

export function bootstrapBlockRegistry(): void {
  if (bootstrapped) return;
  bootstrapped = true;

  registerBlock({
    languages: ["mermaid", "mmd"],
    render: ({ source, options }) => <MermaidBlock chart={source} {...(options as MermaidBlockOptions)} />,
  });

  registerBlock({
    languages: ["xblox", "xblox-json"],
    render: ({ source, options, theme }) => (
      <XbloxBlock document={source} theme={theme} {...(options as XbloxBlockOptions)} />
    ),
  });

  registerBlock({
    languages: ["math"],
    render: ({ source }) => <MathBlock source={source} />,
  });
}

export type BlockRenderOptions = {
  mermaid?: MermaidBlockOptions;
  xblox?: XbloxBlockOptions;
  theme?: "dark" | "light";
};

export function renderRegisteredBlock(language: string, source: string, options: BlockRenderOptions): React.ReactNode | null {
  const definition = getBlock(language);
  if (!definition) return null;
  const Block = definition.render;
  const blockOptions =
    isMermaidLanguage(language) ? options.mermaid : isXbloxLanguage(language) ? options.xblox : undefined;
  return <Block source={source} options={blockOptions} theme={options.theme} />;
}
