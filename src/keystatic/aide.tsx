// Encadré d'aide dans un écran de l'admin : rien n'est enregistré.
import type { BasicFormField } from '@keystatic/core';
import type { ReactNode } from 'react';

export function aide(titre: string, contenu: ReactNode): BasicFormField<null> {
  return {
    kind: 'form',
    label: titre,
    Input() {
      return (
        <div style={{ border: '1px solid #c2a063', borderRadius: 8, padding: '14px 18px', background: '#faf7f1', color: '#4e4b48', font: '14px/1.55 system-ui, sans-serif' }}>
          <p style={{ margin: '0 0 6px', fontWeight: 600, color: '#15181b' }}>{titre}</p>
          {contenu}
        </div>
      );
    },
    defaultValue: () => null,
    parse: () => null,
    serialize: () => ({ value: undefined }),
    validate: (v) => v,
    reader: { parse: () => null },
  };
}

export const liste = (...lignes: ReactNode[]) => (
  <ul style={{ margin: 0, paddingLeft: 18 }}>
    {lignes.map((l, i) => (
      <li key={i}>{l}</li>
    ))}
  </ul>
);
