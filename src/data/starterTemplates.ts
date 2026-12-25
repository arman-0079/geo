import { StarterTemplate } from '../types/geospace';

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'personal',
    name: 'Personal',
    description: 'Everyday browsing, messaging, and media organized in one calm space.',
    icon: 'user',
    accentColor: 'blue',
    countryIso: 'IN',
    locale: 'en-IN',
    appCatalogIds: ['gmail', 'youtube', 'whatsapp'],
  },
  {
    id: 'work',
    name: 'Work',
    description: 'Focused workspace for email, cloud documents, and team planning.',
    icon: 'briefcase',
    accentColor: 'violet',
    countryIso: 'US',
    locale: 'en-US',
    appCatalogIds: ['gmail', 'google-drive', 'notion'],
  },
  {
    id: 'gaming',
    name: 'Gaming',
    description: 'Streams, voice communities, and gaming channels grouped together.',
    icon: 'gamepad',
    accentColor: 'emerald',
    countryIso: 'JP',
    locale: 'ja-JP',
    appCatalogIds: ['youtube', 'discord', 'twitch'],
  },
  {
    id: 'privacy',
    name: 'Privacy',
    description: 'Encrypted mail, private search, and security-conscious bookmarks.',
    icon: 'shield',
    accentColor: 'cyan',
    countryIso: 'CH',
    locale: 'en-CH',
    appCatalogIds: ['proton-mail', 'firefox', 'duckduckgo'],
  },
];
