// Dedicated example document: never load a customer project or the Studio draft.
const incoming = new URLSearchParams(location.search);
const clean = new URLSearchParams({ preview: '1' });
if (['puzzle','opening','chapter1','chapter2','letter','ending'].includes(incoming.get('section'))) clean.set('section', incoming.get('section'));
if (['classic','strawberry','matcha','blue'].includes(incoming.get('theme'))) clean.set('theme', incoming.get('theme'));
clean.set('locale', incoming.get('locale') === 'en' ? 'en' : 'id');
history.replaceState(null, '', location.pathname + '?' + clean);
await import('/src/app.js');
