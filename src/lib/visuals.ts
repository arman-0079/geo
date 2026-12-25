import { SpaceAccentColor, SpaceIconName } from '../types/geospace';
import {
  AtSign,
  BookOpen,
  Briefcase,
  Camera,
  Code2,
  Compass,
  FileText,
  Gamepad2,
  Globe,
  HardDrive,
  Headphones,
  Layers,
  Lock,
  Mail,
  MessageCircle,
  MessagesSquare,
  Music,
  PlayCircle,
  Search,
  Send,
  Shield,
  Sparkles,
  Tv,
  User,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const ACCENT_META: Record<
  SpaceAccentColor,
  {
    label: string;
    hex: string;
    bgSoft: string;
    text: string;
    border: string;
    ring: string;
  }
> = {
  blue: {
    label: 'Blue',
    hex: '#438BFF',
    bgSoft: 'bg-[#438BFF]/14',
    text: 'text-[#2563EB] dark:text-[#6AA5FF]',
    border: 'border-[#438BFF]/30',
    ring: 'ring-[#438BFF]/35',
  },
  violet: {
    label: 'Violet',
    hex: '#8067FF',
    bgSoft: 'bg-[#8067FF]/14',
    text: 'text-[#6D28D9] dark:text-[#A694FF]',
    border: 'border-[#8067FF]/30',
    ring: 'ring-[#8067FF]/35',
  },
  emerald: {
    label: 'Emerald',
    hex: '#23C98B',
    bgSoft: 'bg-[#23C98B]/14',
    text: 'text-[#059669] dark:text-[#4AE0A7]',
    border: 'border-[#23C98B]/30',
    ring: 'ring-[#23C98B]/35',
  },
  amber: {
    label: 'Amber',
    hex: '#F5B94C',
    bgSoft: 'bg-[#F5B94C]/14',
    text: 'text-[#B45309] dark:text-[#F8CA72]',
    border: 'border-[#F5B94C]/30',
    ring: 'ring-[#F5B94C]/35',
  },
  cyan: {
    label: 'Cyan',
    hex: '#38C9E8',
    bgSoft: 'bg-[#38C9E8]/14',
    text: 'text-[#0E7490] dark:text-[#6ADAF2]',
    border: 'border-[#38C9E8]/30',
    ring: 'ring-[#38C9E8]/35',
  },
  rose: {
    label: 'Rose',
    hex: '#FB7185',
    bgSoft: 'bg-[#FB7185]/14',
    text: 'text-[#BE123C] dark:text-[#FDA4AF]',
    border: 'border-[#FB7185]/30',
    ring: 'ring-[#FB7185]/35',
  },
};

export const SPACE_ICONS: Record<SpaceIconName, { label: string; Icon: LucideIcon }> = {
  globe: { label: 'Globe', Icon: Globe },
  user: { label: 'Personal', Icon: User },
  briefcase: { label: 'Work', Icon: Briefcase },
  gamepad: { label: 'Gaming', Icon: Gamepad2 },
  shield: { label: 'Privacy', Icon: Shield },
  compass: { label: 'Explore', Icon: Compass },
  code: { label: 'Dev', Icon: Code2 },
  music: { label: 'Media', Icon: Music },
  layers: { label: 'Layers', Icon: Layers },
  lock: { label: 'Vault', Icon: Lock },
  sparkles: { label: 'Studio', Icon: Sparkles },
  book: { label: 'Reading', Icon: BookOpen },
};

export const APP_ICONS: Record<string, LucideIcon> = {
  'message-circle': MessageCircle,
  send: Send,
  mail: Mail,
  'play-circle': PlayCircle,
  'at-sign': AtSign,
  camera: Camera,
  'messages-square': MessagesSquare,
  headphones: Headphones,
  'hard-drive': HardDrive,
  'file-text': FileText,
  tv: Tv,
  music: Music,
  shield: Shield,
  compass: Compass,
  search: Search,
  globe: Globe,
  code: Code2,
  book: BookOpen,
  layers: Layers,
  sparkles: Sparkles,
};

export function getAppIcon(name: string): LucideIcon {
  return APP_ICONS[name] ?? Globe;
}

export function getSpaceIcon(name: SpaceIconName): LucideIcon {
  return SPACE_ICONS[name]?.Icon ?? Globe;
}
