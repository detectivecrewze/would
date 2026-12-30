// A fictional, silent example; the real renderer imports this only via form-example.html's import map.
export function loadGift() {
  const en = new URLSearchParams(location.search).get('locale') === 'en';
  const photo = '/assets/form-sample.svg';
  return {
    locale: en ? 'en' : 'id', theme: 'classic', sender: 'Raka', recipient: 'Naya', puzzle: { photo },
    cover: { kicker: en ? 'A little courage, a lot of feelings' : 'Sedikit berani, banyak rasa', title: en ? 'Some stories start with a simple hello.' : 'Ada cerita yang mulainya cuma dari halo.', hint: en ? 'A fictional example. Read to the end.' : 'Contoh cerita fiktif. Baca sampai akhir, ya.', photo },
    memory: { label: en ? 'CHAPTER 01 / THE BEGINNING' : 'CHAPTER 01 / AWAL CERITA', title: en ? 'It started with one conversation.' : 'Awalnya cuma satu obrolan.', body: en ? 'Then I started looking forward to hearing from you. The ordinary days felt a little warmer.' : 'Lalu aku mulai menunggu kabar darimu. Hari yang biasa jadi terasa sedikit lebih hangat.', caption: en ? 'little moments, big feelings' : 'hal kecil yang ternyata berarti', photo },
    reasons: { label: en ? 'CHAPTER 02 / WHY YOU' : 'CHAPTER 02 / KENAPA KAMU', title: en ? 'Three little things I love about you.' : 'Tiga hal kecil yang aku suka dari kamu.', items: en ? ['You make me feel heard.', 'I can be myself around you.', 'You make ordinary days feel special.'] : ['Kamu selalu bikin aku merasa didengar.', 'Aku bisa jadi diri sendiri di dekatmu.', 'Hari biasa jadi lebih seru kalau ada kamu.'], note: en ? 'Small things, a feeling that keeps growing.' : 'Dari hal kecil itu, rasanya tumbuh pelan-pelan.', photo },
    letter: { label: en ? 'CHAPTER 03 / A LITTLE HONESTY' : 'CHAPTER 03 / JUJUR SEBENTAR', title: en ? 'So, here is what I want to say…' : 'Jadi, ini yang ingin aku bilang…', body: en ? "I like you, Naya. I don't have a perfect speech, just a feeling that has been growing for a while. I'd love to get to know you a little more, if you feel the same." : 'Aku suka kamu, Naya. Nggak punya kalimat paling sempurna, cuma perasaan yang sudah tumbuh cukup lama. Kalau kamu juga mau, aku ingin kita saling kenal lebih dekat lagi.', signoff: en ? 'From me, with a little courage' : 'Dari aku, yang akhirnya berani' },
    question: { label: 'THE FINAL PANEL', title: en ? 'Shall we write the next chapter together?' : 'Mau kita lanjutkan cerita ini berdua?', yes: en ? 'Yes, let’s try!' : 'Iya, mau!', no: en ? 'Not yet' : 'Belum dulu', yesBody: en ? 'A new little beginning for us.' : 'Berarti ini awal cerita kecil kita yang baru.', noBody: en ? 'Thank you for being honest and reading my story.' : 'Terima kasih sudah jujur dan membaca ceritaku.' },
    music: { title: '', artist: '', coverUrl: '', url: '', source: 'upload' },
  };
}
