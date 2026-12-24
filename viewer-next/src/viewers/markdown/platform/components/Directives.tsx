import React, { useEffect, useRef, type ComponentType } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CircleHelp,
  FlaskConical,
  Info,
  Lightbulb,
  Quote,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { registerDirective } from "@/viewers/markdown/platform/registries/directiveRegistry";

type DirectiveProps = {
  title?: string;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  label: string;
};

function DirectiveBox({ title, children, icon, label }: DirectiveProps) {
  return (
    <aside className={`pm-directive-box pm-directive-box--${label.toLowerCase()}`} aria-label={label}>
      <div className="pm-directive-box__head">
        {icon ? <span className="pm-directive-box__icon">{icon}</span> : null}
        <strong className="pm-directive-box__label">{title ?? label}</strong>
      </div>
      <div className="pm-directive-box__body">{children}</div>
    </aside>
  );
}

function register(
  name: string,
  category: "admonition" | "scientific" | "education" | "meta",
  component: ComponentType<{ title?: string; children?: React.ReactNode }>,
) {
  registerDirective({ name, category, component });
}

export function bootstrapDirectiveRegistry(): void {
  register("note", "admonition", (props) => (
    <DirectiveBox {...props} label="Note" icon={<Info aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("tip", "admonition", (props) => (
    <DirectiveBox {...props} label="Tip" icon={<Lightbulb aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("warning", "admonition", (props) => (
    <DirectiveBox {...props} label="Warning" icon={<AlertTriangle aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("danger", "admonition", (props) => (
    <DirectiveBox {...props} label="Danger" icon={<ShieldAlert aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("definition", "scientific", (props) => (
    <DirectiveBox {...props} label="Definition" icon={<BookOpen aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("theorem", "scientific", (props) => (
    <DirectiveBox {...props} label="Theorem" icon={<Sparkles aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("proof", "scientific", (props) => (
    <DirectiveBox {...props} label="Proof" icon={<CheckCircle2 aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("example", "scientific", (props) => (
    <DirectiveBox {...props} label="Example" icon={<Quote aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("exercise", "education", (props) => (
    <DirectiveBox {...props} label="Exercise" icon={<CircleHelp aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("answer", "education", (props) => (
    <DirectiveBox {...props} label="Answer" icon={<CheckCircle2 aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("question", "education", (props) => (
    <DirectiveBox {...props} label="Question" icon={<CircleHelp aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("citation", "meta", (props) => (
    <DirectiveBox {...props} label="Citation" icon={<Quote aria-hidden="true" className="h-4 w-4" />} />
  ));
  register("experiment", "scientific", (props) => (
    <DirectiveBox {...props} label="Experiment" icon={<FlaskConical aria-hidden="true" className="h-4 w-4" />} />
  ));
}

