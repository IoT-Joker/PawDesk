// Executed only in the isolated, anonymous UGREENlink view. Never evaluate page data as code.
(mode, name) => {
  const rows = [...document.querySelectorAll('.file-item')].filter(e => e.clientWidth);
  const label = row => row.querySelector('.name-text .text');
  const text = row => label(row)?.innerText.trim();
  const find = target => rows.filter(row => text(row) === target);
  if (document.querySelector('input[type=password]')) return 'blocked';
  if (mode === 'list') return rows.map(text).filter(s => /^PawDesk-v\d{1,7}\.\d{1,7}\.\d{1,7}$/.test(s)).slice(0, 128);
  if (mode === 'select') {
    if (find('latest.json').length !== 1 || find('PawDesk.exe').length !== 1) return false;
    const row = find(name)[0];
    if (!row.classList.contains('active')) label(row).click();
    return true;
  }
  if (mode === 'download') {
    const selected = rows.filter(row => row.classList.contains('active'));
    if (selected.length !== 1 || text(selected[0]) !== name) return false;
    const button = [...document.querySelectorAll('button')].find(b =>
      b.clientWidth && !b.disabled && /^(下载|下載|download)$/i.test(b.innerText.trim()));
    if (!button) return false;
    button.click();
    return true;
  }
  const matches = find(name);
  if (matches.length !== 1) return false;
  label(matches[0]).dispatchEvent(new MouseEvent('dblclick', {bubbles:true, cancelable:true, detail:2}));
  return true;
}
