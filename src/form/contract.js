export const FORM_VERSION = 1;
export const PROTOTYPE_KEY = 'confession:dfy-form:prototype:v1';
export const PHOTO_ROLES = ['puzzle', 'cover', 'memory', 'reasons'];
export const INTENTS = ['like', 'closer', 'date', 'custom'];
export const TONES = ['casual', 'sweet', 'playful', 'romantic'];
export const THEMES = ['classic', 'strawberry', 'matcha', 'blue'];
export const LIMITS = { photo: 8 * 1024 * 1024, mp3: 25 * 1024 * 1024, text: 60000 };
export function emptyAnswers() {
  return { version: FORM_VERSION, interfaceLocale: 'id', contentLanguage: 'id', people: { sender: '', recipient: '', nickname: '', relationship: 'getting-close', whatsapp: '' }, intent: 'like', story: { beginning: '', reasons: ['', '', ''], ownText: '', brief: '', allowPolish: false }, letterMode: 'assist', tone: 'sweet', theme: 'classic', reusePhoto: false, music: { title: '', artist: '' }, ending: { question: '', yes: '', no: '', yesBody: '', noBody: '' }, deadline: '', notes: '' };
}
export function restoreAnswers(saved) {
  const a = emptyAnswers();
  if (!saved || saved.version !== FORM_VERSION) return a;
  for (const key of ['interfaceLocale','contentLanguage','intent','letterMode','tone','theme']) {
    const values = { interfaceLocale:['id','en'], contentLanguage:['id','en','id-en'], intent:INTENTS, letterMode:['assist','own'], tone:TONES, theme:THEMES }[key];
    if (values.includes(saved[key])) a[key] = saved[key];
  }
  for (const [group, keys] of Object.entries({ people:['sender','recipient','nickname','relationship','whatsapp'], story:['beginning','ownText','brief'], music:['title','artist'], ending:['question','yes','no','yesBody','noBody'] })) {
    for (const key of keys) if (typeof saved[group]?.[key] === 'string') a[group][key] = saved[group][key];
  }
  if (Array.isArray(saved.story?.reasons)) a.story.reasons = a.story.reasons.map((_, i) => typeof saved.story.reasons[i] === 'string' ? saved.story.reasons[i] : '');
  a.story.allowPolish = saved.story?.allowPolish === true;
  a.reusePhoto = saved.reusePhoto !== false;
  for (const key of ['deadline','notes']) if (typeof saved[key] === 'string') a[key] = saved[key];
  return a;
}
export function validateStep(a, step) {
  const errors = [];
  if (step === 1) {
    if (!a.people.sender.trim()) errors.push('people.sender');
    if (!a.people.recipient.trim()) errors.push('people.recipient');
  }
  if (step === 2) {
    const key = a.letterMode === 'own' ? 'ownText' : 'brief';
    if (!a.story[key].trim() || a.story[key].length > LIMITS.text) errors.push('story.' + key);
  }
  if (step === 4 && a.intent === 'custom' && !a.ending.question.trim()) errors.push('ending.question');
  return errors;
}
export function suggestedQuestion(intent, en = false) {
  return (en ? { like:'Can I get to know you a little better?', closer:'Shall we get a little closer?', date:'Would you like to be my partner?', custom:'' } : { like:'Boleh aku kenal kamu lebih dekat lagi?', closer:'Mau kita saling kenal lebih dekat?', date:'Mau nggak jadi pacarku?', custom:'' })[intent] || '';
}
export function hasUrgentDeadline(value, now = Date.now()) {
  if (!value) return false;
  const timestamp = Date.parse(value + '+07:00');
  return Number.isFinite(timestamp) && timestamp < now + 24 * 60 * 60 * 1000;
}
export function exampleUrl(theme, section, locale) {
  const safeSection = ['puzzle','opening','chapter1','chapter2','letter','ending'].includes(section) ? section : 'puzzle';
  return '/form-example.html?' + new URLSearchParams({ preview:'1', theme:THEMES.includes(theme) ? theme : 'classic', section:safeSection, locale:locale === 'en' ? 'en' : 'id' });
}
