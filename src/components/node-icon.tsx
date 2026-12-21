import {
  Bot,
  Braces,
  Circle,
  CircleDot,
  Clock,
  Code2,
  CreditCard,
  FileText,
  FormInput,
  GitBranch,
  Globe,
  Hash,
  Mail,
  MessageSquare,
  MousePointerClick,
  Send,
  ShieldCheck,
  Table,
  Webhook,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  Bot,
  Braces,
  CircleDot,
  Clock,
  Code2,
  CreditCard,
  FileText,
  FormInput,
  GitBranch,
  Globe,
  Hash,
  Mail,
  MessageSquare,
  MousePointerClick,
  Send,
  ShieldCheck,
  Table,
  Webhook,
};

export function NodeIcon({ name, size = 16 }: { name: string; size?: number }) {
  const Icon = ICONS[name] ?? Circle;
  return <Icon size={size} strokeWidth={1.9} aria-hidden="true" />;
}

export function nodeTone(category: string): { fg: string; bg: string } {
  switch (category) {
    case "trigger":
      return { fg: "var(--accent)", bg: "var(--accent-soft)" };
    case "core":
      return { fg: "var(--info)", bg: "var(--info-soft)" };
    case "ai":
      return { fg: "var(--success)", bg: "var(--success-soft)" };
    default:
      return { fg: "var(--text)", bg: "var(--surface-2)" };
  }
}
