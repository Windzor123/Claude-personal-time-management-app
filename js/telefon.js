// Na kakšnem telefonu in kako aplikacija teče.

export const naIPhonu = /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Besedilno datoteko preda brskalniku za prenos. Ali je res shranjena, brskalnik ne pove. */
export function prenesi(ime, besedilo) {
  const naslov = URL.createObjectURL(new Blob([besedilo], { type: 'text/plain' }));
  Object.assign(document.createElement('a'), { href: naslov, download: ime }).click();
  setTimeout(() => URL.revokeObjectURL(naslov), 60_000);
}

/** true, kadar je odprta z ikone na začetnem zaslonu, ne v zavihku brskalnika. */
export const zIkone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
