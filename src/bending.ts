import { settings } from './cloth';

/** Three values of `bending`, each with what it does to the page. */
const VALUES = [
  { value: 0, note: 'Nothing resists folding. The free edge kinks into small sharp creases and the page rolls into a thin tube.' },
  { value: 0.15, note: 'The default. A few long folds, and the free side still flaps out as it swings.' },
  { value: 1, note: 'The folds get wider and rounder, the page keeps more of its width. Above 0.6, I see no difference.' },
];

/** The playground of section 7: one setting, three values. */
export function bendingControls(root: HTMLElement): void {
  const panel = document.createElement('div');
  panel.className = 'controls';
  const row = document.createElement('div');
  const note = document.createElement('p');
  row.append('bending');
  for (const { value, note: text } of VALUES) {
    const button = document.createElement('button');
    button.textContent = String(value);
    button.addEventListener('click', () => {
      settings.bending = value;
      note.textContent = text;
      row.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    });
    row.append(button);
    if (value === settings.bending) button.click();
  }
  panel.append(row, note);
  root.append(panel);
}
