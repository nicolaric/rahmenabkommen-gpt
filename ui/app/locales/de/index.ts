import { chatKitLocales } from '@yeos/shared/chat-kit/locales';
import type { ResourceLanguage } from 'i18next';
import common from './common';
import help from './help';

export default {
  common,
  chatKit: chatKitLocales.de,
  help,
} satisfies ResourceLanguage;
