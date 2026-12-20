// The Greek bundle loads on demand in the app. Tests that read Greek text import this file first (before any src module).
import { setLocale } from '../../src/i18n/index.js';

await setLocale('el');
