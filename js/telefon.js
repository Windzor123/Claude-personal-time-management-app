// Na kakšnem telefonu in kako aplikacija teče.

export const naIPhonu = /iPhone|iPad|iPod/.test(navigator.userAgent);

/** true, kadar je odprta z ikone na začetnem zaslonu, ne v zavihku brskalnika. */
export const zIkone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
