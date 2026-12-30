import { describe, expect, it } from 'vitest';
import { GLOSSARY_KEYS, GUIDE } from './guide';

describe('textos del modo guía', () => {
  it.each(['es', 'en'] as const)('en "%s" cada término tiene nombre y texto', (lang) => {
    expect(Object.keys(GUIDE[lang].glossary).sort()).toEqual([...GLOSSARY_KEYS].sort());
    for (const key of GLOSSARY_KEYS) {
      expect(GUIDE[lang].glossary[key].term.trim()).not.toBe('');
      expect(GUIDE[lang].glossary[key].text.trim()).not.toBe('');
    }
    for (const a of GUIDE[lang].actions) expect(`${a.name}${a.text}`.trim()).not.toBe('');
  });
});
