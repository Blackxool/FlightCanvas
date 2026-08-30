function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' })[character]);
}

export function renderFlightCardMarkup(card = {}) {
  const aircraft = String(card.aircraftType || '').trim();
  const title = String(card.title || '').trim();
  const routeColor = String(card.routeColor || 'var(--accent)').trim();
  return `<article class="flight-card-mini" data-card-layout="${escapeHtml(card.layout || '2x1')}">${title ? `<div class="flight-card-title">${escapeHtml(title)}</div>` : ''}${aircraft ? `<div class="flight-card-aircraft">${escapeHtml(aircraft)}</div>` : ''}<div class="flight-card-head"><span>${escapeHtml(card.flightNumber || '未命名航班')}</span><span>${escapeHtml(card.date || '日期未知')}</span></div><div class="flight-card-flow"><div><b>${escapeHtml(card.originIata || '---')}</b><small>${escapeHtml(card.originLabel || card.originIata || '未知')}</small><em>${escapeHtml(card.departureTime || '--:--')}</em></div><i class="flight-card-arrow" style="--flight-route-color:${escapeHtml(routeColor)}"><small>${escapeHtml(card.distanceLabel || '0 km')}</small><span></span></i><div><b>${escapeHtml(card.destinationIata || '---')}</b><small>${escapeHtml(card.destinationLabel || card.destinationIata || '未知')}</small><em>${escapeHtml(card.arrivalTime || '--:--')}</em></div></div><div class="flight-card-footer"><span>${escapeHtml(card.aircraftType || '未知机型')}</span><span class="flight-card-remark">${escapeHtml(card.remark || '')}</span><span>${escapeHtml(card.registration || '注册号未知')}</span></div></article>`;
}
