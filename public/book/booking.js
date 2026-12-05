// Use only the public scheduler iframe URL from Google's Inline booking page.
const googleEmbedUrl = '';
const backRoutes = new Map([
  ['bodywork', 'Back to Restore'],
  ['music', 'Back to Inner Expression'],
  ['business', 'Back to Growth OS'],
]);
const from = new URLSearchParams(location.search).get('from');
if (backRoutes.has(from)) {
  const back = document.querySelector('#booking-back');
  back.href = '/#' + from;
  back.textContent = backRoutes.get(from);
}
if (googleEmbedUrl) {
  try {
    const embed = new URL(googleEmbedUrl);
    const publicBooking = /^\/(?:calendar\/(?:u\/\d+\/)?)?appointments\/schedules\/[^/]+\/?$/;
    if (embed.origin !== 'https://calendar.google.com' || embed.username || embed.password || !publicBooking.test(embed.pathname)) throw new Error('Expected a public Google appointment schedule URL');
    const direct = new URL(embed);
    direct.searchParams.delete('gv');
    document.querySelector('#booking-direct').href = direct.href;
    document.querySelector('#booking-frame').src = embed.href;
    document.querySelector('#booking-notice').hidden = true;
    document.querySelector('#booking-calendar').hidden = false;
  } catch {
    // Keep the honest unavailable state if the configuration is missing or invalid.
  }
}
